/* Site skins use the same seven canvas slots and playback budget as Original.
   This is a plain script so it also works in a local file preview. */
(function () {
  "use strict";

  const hosts = {
    hero: ".hero",
    stars: ".stars-chart",
    projects: ".projects-field",
    opensource: ".proof-field",
    experience: "#experience .section-heading",
    about: "#about .section-heading",
    contact: ".contact-field",
  };
  const root = document.documentElement;
  const slots = [];
  const $ = (selector) => document.querySelector(selector);

  // Leave the original hosts in place for switching back. Do not modify the
  // generated templates or keep two sets of canvases alive.
  function prepare() {
    for (const [scene, host] of Object.entries(hosts)) {
      const canvas = $("#" + scene + " canvas[data-effect]");
      const frame = document.createElement("div");
      frame.className = "skin-only art art-" + scene;
      frame.setAttribute("aria-hidden", "true");
      if (scene === "hero") {
        frame.innerHTML =
          '<i class="reg r1"></i><i class="reg r2"></i><i class="reg r3"></i><i class="reg r4"></i>' +
          '<span class="coordinate">X / Y / Z</span><span class="measure"></span>' +
          '<i class="spark a"></i><i class="spark b"></i><i class="spark c"></i><i class="spark d"></i>';
      }
      $(host).append(frame);
      slots.push({ scene, canvas, frame, original: canvas.parentElement });
    }
    root.classList.add("skins-ready");
  }

  function layout(skin, label) {
    const initial = !slots.length;
    if (initial) prepare();
    root.dataset.skin = skin;
    $(".scene-name").textContent = label;
    for (const slot of slots) {
      if (!initial) {
        // A WebGL context cannot be reused for a Canvas2D renderer (or vice versa).
        const old = slot.canvas;
        const backend = old.dataset.backend;
        if (backend === "webgl" || backend === "webgl2") {
          old.getContext(backend)?.getExtension("WEBGL_lose_context")?.loseContext();
        }
        slot.canvas = old.cloneNode(false);
        slot.canvas.removeAttribute("width");
        slot.canvas.removeAttribute("height");
        delete slot.canvas.dataset.backend;
        old.remove();
      }
      slot.frame.classList.remove("poster");
      slot.frame.style.removeProperty("--still");
      if (slot.scene === "hero" && skin !== "original") {
        // CSS resolves these only if the effect bundle fails to load.
        for (const tone of ["light", "dark"]) {
          slot.frame.style.setProperty("--cover-" + tone, frameUrl(skin, slot.scene, tone));
        }
      }
      (skin === "original" ? slot.original : slot.frame).prepend(slot.canvas);
    }
  }

  // When layout height changes, keep the same section or an open case / PR
  // group under the fixed header. All interactive content stays in the DOM.
  function rememberPlace() {
    const sections = [...document.querySelectorAll("main > section")];
    const atTop = scrollY < 1;
    const line = Math.min(innerHeight * 0.32, 230);
    const bottom = Math.abs(scrollY + innerHeight - root.scrollHeight) < 3;
    const active = sections.filter((s) => s.getBoundingClientRect().top <= line).pop() || sections[0];
    let anchor = active;
    for (const item of active.querySelectorAll(
      ".project-filter-bar,.project-group,.cards,.case-study,.proof-all,.proof-repo,.timeline-item",
    )) {
      const r = item.getBoundingClientRect();
      if (r.height > 0 && r.top <= line && r.bottom >= line) anchor = item;
    }
    const cover = () => $(".topbar").getBoundingClientRect().bottom;
    const oldTop = anchor.getBoundingClientRect().top - cover();
    const offset = Math.max(0, -oldTop / anchor.offsetHeight);
    return () => {
      let dest = anchor.getBoundingClientRect().top + scrollY - cover();
      dest += oldTop <= 0 ? offset * anchor.offsetHeight : -oldTop;
      if (active === sections[0] && atTop) dest = 0;
      scrollTo({ top: bottom ? root.scrollHeight : dest, behavior: "instant" });
    };
  }

  // Small WebGL 1 driver. The controller owns playback and resizing.
  function drawProgram(gl, vertex, fragment, data, stride, indices, lines = []) {
    function shader(type, code) {
      const s = gl.createShader(type);
      gl.shaderSource(s, code);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      return s;
    }
    const program = gl.createProgram();
    for (const s of [shader(gl.VERTEX_SHADER, vertex), shader(gl.FRAGMENT_SHADER, fragment)]) {
      gl.attachShader(program, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const uniform = (name) => gl.getUniformLocation(program, name);
    const buffers = [];
    function upload(type, src) {
      const b = gl.createBuffer();
      buffers.push(b);
      gl.bindBuffer(type, b);
      gl.bufferData(type, src, gl.STATIC_DRAW);
    }
    upload(gl.ARRAY_BUFFER, new Float32Array(data));
    const pos = gl.getAttribLocation(program, "attr");
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, stride, gl.FLOAT, false, 0, 0);
    if (indices || lines.length) upload(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices || lines));
    const loc = Object.fromEntries(
      ["time", "aspect", "mouse", "pixel", "scroll", "isLine"].map((k) => [k, uniform(k)]),
    );
    gl.clearColor(0, 0, 0, 0);
    if (indices) {
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
    } else {
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    return {
      draw(time, ratio, x, y, scroll) {
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform1f(loc.time, time);
        gl.uniform1f(loc.aspect, gl.drawingBufferWidth / gl.drawingBufferHeight);
        gl.uniform2f(loc.mouse, x, y);
        gl.uniform1f(loc.pixel, ratio);
        gl.uniform1f(loc.scroll, scroll);
        if (indices) gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
        else {
          if (lines.length) {
            gl.uniform1f(loc.isLine, 1);
            gl.drawElements(gl.LINES, lines.length, gl.UNSIGNED_SHORT, 0);
          }
          gl.uniform1f(loc.isLine, 0);
          gl.drawArrays(gl.POINTS, 0, data.length / stride);
        }
      },
      destroy() {
        buffers.forEach((b) => gl.deleteBuffer(b));
        gl.deleteProgram(program);
      },
    };
  }
  const uniforms = `
precision highp float;
uniform float time,aspect,pixel,scroll;
uniform vec2 mouse;
const float tau=6.28318530718;
mat2 rot(float a) {float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
`;
  function stage(getProgram, canvas, config, canvasLost) {
    const { scene, ratio, speed, reduced } = config;
    const gl = canvas.getContext("webgl", {
      antialias: config.look === "chrome",
      alpha: true,
      premultipliedAlpha: true,
      depth: config.look === "chrome",
    });
    if (!gl || gl.isContextLost()) throw Error("no-gpu");
    const program = getProgram(gl, config);
    let x = 0,
      y = 0,
      tx = 0,
      ty = 0,
      lost = false;
    const onLost = () => {
      lost = true;
      canvasLost();
    };
    const move = (e) => {
      if (e.pointerType === "touch") return;
      tx = (e.clientX / innerWidth) * 2 - 1;
      ty = 1 - (e.clientY / innerHeight) * 2;
    };
    if (scene === "hero" && !reduced) window.addEventListener("pointermove", move, { passive: true });
    canvas.addEventListener("webglcontextlost", onLost);
    return {
      isAvailable: () => !lost,
      render({ time, delta }) {
        if (lost) return;
        const ease = 1 - Math.exp(-delta * 4.5);
        x += (tx - x) * ease;
        y += (ty - y) * ease;
        let scroll = 0;
        if (!reduced && config.look === "vector") {
          const rect = canvas.getBoundingClientRect();
          if (scene === "stars") scroll = Math.min(1, Math.max(0, (1 - rect.top / innerHeight) / 0.54));
          if (scene === "hero") scroll = Math.min(1, Math.max(0, scrollY / Math.max(1, rect.height * 0.91)));
          if (scene === "contact")
            scroll = Math.min(1, Math.max(0, (innerHeight - rect.top) / (rect.height * 0.82)));
        }
        program.draw(time * speed, ratio, x, y, reduced && scene !== "hero" ? 1 : scroll);
      },
      destroy() {
        canvas.removeEventListener("webglcontextlost", onLost);
        window.removeEventListener("pointermove", move);
        program.destroy();
      },
      getStats: () => ({ backend: "webgl" }),
    };
  }

  // Closed sections use a smoothly twisting, variable-radius tube. Long strips
  // sweep a much flatter elliptical section along a sine curve.
  const geometry = {
    hero: `
    float f=u*3.;
    float r=2.04-.92*cos(f+.18*sin(t))+.08*cos(4.*u-t);
    float a=2.*u+.14*sin(f)-.34+.24*sin(t*.48);
    vec3 p=vec3(r*cos(a),r*sin(a),1.07*sin(f)+.14*cos(u*2.-t));
    p.yz=rot(.30+.33*sin(t*.68)) * p.yz;
    p.xz=rot(-.23+.32*sin(t*.51)) * p.xz;
    p.xy=rot(.66+time*.054)*p.xy;
    return p;`,
    projects: `
    float v=u/tau-.5;
    float a=1.3*u-t;
    return vec3(v*7.,.56*sin(a)+.34*v,.55*cos(a));`,
    opensource: `
    float v=u/tau-.5;
    float a=3.38*u-t*.7;
    vec3 p=vec3(1.63*cos(a),4.6*v,1.63*sin(a));
    p.yz=rot(-.34)*p.yz;
    p.xy=rot(-.5+.12*cos(t))*p.xy;
    return p;`,
    experience: `
    float v=u/tau-.5;
    return vec3(v*7.,.48*sin(u*1.8-t),.66*cos(u*1.8-t));`,
    about: `
    vec3 p=vec3(2.25*cos(u),2.25*sin(u),.64*cos(u*2.+t));
    p.yz=rot(1.+.25*sin(t))*p.yz;
    p.xy=rot(.17)*p.xy;
    return p;`,
    contact: `
    float r=2.46+.4*cos(2.*u+t);
    vec3 p=vec3(r*cos(u),r*sin(u*2.)*.67,1.22*sin(u));
    p.yz=rot(.23+.41*sin(t*.7))*p.yz;
    p.xy=rot(.39+.16*cos(t))*p.xy;
    return p;`,
  };
  function chrome(gl, { scene, design, mobile }) {
    const wide = ["projects", "experience"].includes(scene);
    const woven = scene === "hero" || scene === "contact";
    const vertex =
      uniforms +
      `
    attribute vec2 attr;
    varying vec3 N,P;
    varying float Shade;
    vec3 spine(float u,float t){${geometry[scene]}}
    void main(){
      float u=attr.x*tau, v=attr.y*tau, t=time*.32;
      vec3 c=spine(u,t);
      vec3 tangent=normalize(spine(u+.004,t)-spine(u-.004,t));
      vec3 side=normalize(cross(tangent,vec3(0.,0.,1.)));
      vec3 up=normalize(cross(side,tangent));
      float twist=${wide ? "u*1.42-t*.72" : scene === "about" ? "u*1.5+t*.8" : "u+.4*sin(u*3.+t)"};
      vec3 a=side*cos(twist)+up*sin(twist);
      vec3 b=up*cos(twist)-side*sin(twist);
      vec2 radius=${wide ? "vec2(.94,.115)*(.16+.84*pow(max(0.,sin(u*.5)),.52))" : woven ? "vec2(.748,.609)*(1.+.112*sin(u*4.-t))" : scene === "about" ? "vec2(.86,.24)" : "vec2(.506,.254)"};
      vec3 normal=normalize(a*cos(v)/radius.x+b*sin(v)/radius.y);
      vec3 p=c+a*cos(v)*radius.x+b*sin(v)*radius.y;
      N=normal; P=p;
      // Soft self-occlusion from neighbouring sweeps near a crossing.
      float shade=1.;
      ${
        woven
          ? `for(int i=0;i<12;i++){
        float q=float(i)*tau/12.;
        vec3 d=spine(q,t)-p;
        float ds=dot(d,d);
        shade-=.33*max(0.,dot(normal,normalize(d)))*exp(-.345*ds);
      }`
          : ""
      }
      Shade=clamp(shade,.22,1.);
      float scale=${wide ? "min(.303,.94/(aspect*1.48))" : "min(1.,aspect)*.258/aspect"};
      vec2 projected=p.xy*vec2(scale,aspect*scale);
      gl_Position=vec4(projected,-p.z*.094,1.-p.z*.038);
    }`;
    const frag =
      uniforms +
      `
    varying vec3 N,P;
    varying float Shade;
    float band(float x,float start,float end,float feather) {
      return smoothstep(start-feather,start+feather,x)*(1.-smoothstep(end-feather,end+feather,x));
    }
    void main(){
      vec3 n=normalize(N);
      vec3 eye=normalize(vec3(0.,0.,26.)-P);
      vec3 r=reflect(-eye,n);
      r.xz=rot(.38*mouse.x+.14*sin(time*.24))*r.xz;
      r.yz=rot(-.23+.24*mouse.y)*r.yz;
      float y=r.y+.10*r.x+.05*P.y+.07*sin(3.*r.z);
      float x=r.x-.06*r.y+.05*P.x;
      vec3 shade=vec3(.031,.039,.053);
      vec3 silver=vec3(.91,.948,1.);
      vec3 amber=vec3(1.,.534,.163);
      // Studio ceiling, horizon, backlit cyclorama and two long strip lights.
      vec3 col=mix(shade,vec3(.27,.31,.354),.57+.43*r.z);
      col+=silver*(.76*smoothstep(.02,.88,y)+.19*(1.-smoothstep(-.96,-.69,y)));
      col=mix(col,vec3(.006,.009,.016),band(y,-.61,.045,.047)*.88);
      float panel=band(y,.145,.435,.054)*smoothstep(-.83,.44,r.z+.32*x);
      col+=silver*(panel*.73+.61*band(y,.09,.115,.012));
      col=mix(col,shade,.82*band(x,-.88,-.48,.074)*smoothstep(-.27,.47,r.z));
      col+=silver*(.65*band(x,-.527,-.49,.024)+.73*band(x,.72,.84,.047))*smoothstep(-.43,.21,r.z);
      col+=silver*.43*band(y,-.72,-.647,.022);
      col+=vec3(.92,.96,1.)*.41*pow(abs(r.y),5.);
      float heat=smoothstep(-.1,.8,x-r.z*.46);
      float warmLine=band(y,-.53,-.405,.055)+.83*band(y,-.319,-.295,.015);
      col+=amber*warmLine*(.15+.97*heat);
      col=mix(col,vec3(.93,.45,.118),.85*heat*band(y,-.99,-.55,.105));
      col+=amber*.61*band(x,-.91,-.85,.024)*(1.-smoothstep(-.42,.51,y));
      col+=silver*.65*pow(max(0.,dot(r,normalize(vec3(-.43,.72,-.44)))),22.);
      float rim=pow(1.-max(0.,dot(n,eye)),4.);
      col=col*Shade*(.78+.25*smoothstep(-2.,1.8,P.z));
      col=mix(col,${shaderColor(design.colors.rim)},.83*rim);
      gl_FragColor=vec4(col,1.);
    }`;
    const uCount = (mobile ? 164 : 236) * (scene === "opensource" ? 1.5 : 1),
      vCount = mobile ? 36 : 56;
    const data = [],
      indices = [];
    for (let i = 0; i <= uCount; i++) {
      for (let j = 0; j <= vCount; j++) {
        data.push(i / uCount, j / vCount);
        if (i === uCount || j === vCount) continue;
        const a = i * (vCount + 1) + j,
          b = a + vCount + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    return drawProgram(gl, vertex, frag, data, 2, indices);
  }

  // A regular parametric sheet for the landscape, a ring and the graph.
  // The third attribute samples the *real* cumulative series, also drawn by the SVG.
  const landscape = `
  float a=attr.x, b=attr.y, t=time*.38;
  float u=(a-.5)*2., v=(b-.5)*2.;
  float w=u+.25*v;
  float d=exp(-2.28*(w*w+v*v*.76));
  float z=.54*cos(3.7*w-.86*v+t*.78)*sin(3.*v+1.6+t*.52)
        +.21*sin(5.2*w+3.6*v+t)+.12*cos(2.2*w+6.3*v-t*.84);
  z+=.39*d+.08*sin(2.*v-4.*w);
  float depth=1.+.23*v;
  vec2 sheet=vec2((u+.23*v)*1.1,(z*.72-.47*v-.24*u)*.94-.06)*depth;
  sheet+=mouse*vec2(.046,.068)*(v+.7);
  float phase=mod(time,28.);
  float morph=smoothstep(6.,11.,phase)*(1.-smoothstep(18.,23.,phase));
  float f=a*tau,g=b*tau;
  float radius=.62+.246*cos(g)+.085*sin(3.*f+t*.85);
  vec3 ring=vec3(radius*cos(f),radius*sin(f),.26*sin(g)+.18*sin(f*3.+t));
  if (mod(time,56.)>=28.){
    float r=.78+.082*sin(f*5.+t)*sin(g*3.);
    ring=r*vec3(cos(f)*sin(g*.5),sin(f)*sin(g*.5),cos(g*.5));
  }
  ring.xz=rot(.72+t*.24+mouse.x*.18)*ring.xz;
  ring.yz=rot(.56+.41*sin(t*.57))*ring.yz;
  ring.xy=rot(-.34+t*.075)*ring.xy;
  vec2 torus=ring.xy*vec2(min(1.,1./aspect),min(1.,aspect))*(1.+ring.z*.15);
  float slope=smoothstep(-.48,.89,z);
  float glow=.5+.5*cos(12.*b+3.*u+t*.77);
  float key=fract(b*16.);
  float trace=1.-smoothstep(.0,.065,min(key,1.-key));
  light=mix(.16+.55*slope+.28*glow+.36*trace,.33+.68*smoothstep(-.56,.68,ring.z),morph);
  alpha=mix(smoothstep(.0,.20,a)*smoothstep(0.,.13,1.-a)*smoothstep(0.,.17,b)*(.45+.55*b),.79,morph);
  size=mix((1.06+1.4*b+.46*trace),1.35+ring.z*.64,morph);
  pos=mix(sheet,torus,morph);
  warm=(1.-smoothstep(.001,.008,abs(b-.625)))*smoothstep(-.4,.36,u)*.97;
  float close=smoothstep(.02,.94,scroll);
  pos=mix(pos,vec2(u*.89,attr.z*1.44-.73),close);
  alpha*=1.-.90*close;
  size*=1.-.35*close;
`;
  const chart = `
  float u=attr.x,v=attr.y;
  float f=smoothstep(.08,1.,scroll);
  float wav=.21*sin(u*7.+5.*v+time*.49)+.1*cos(8.*v-time*.28);
  float yy=mix(.44+.21*(v-.5)+wav,attr.z*(.08+.92*v),f);
  pos=vec2(2.*u-1.,yy*2.-1.);
  light=.43+.57*v;
  alpha=mix(.45,.27,f)*v*v;
  size=1.56;
`;
  const cubes = `
  vec3 p=attr.xyz;
  float t=time*.43;
  vec2 offset=vec2(mod(attr.w,3.)-1.,floor(attr.w/3.)-1.);
  p.xz+=offset*1.14;
  p.y+=.16*sin(t*1.7+attr.w*1.3)+.56*cos(offset.x*2.+t)*cos(offset.y*2.+t);
  p.xz=rot(.7854+.16*sin(t*.36))*p.xz;
  p.yz=rot(.55)*p.yz;
  pos=p.xy*vec2(.39,.45);
  light=.48+.39*p.z*.5+.22*p.y;
  warm=attr.w==4.?1.:0.;
  alpha=.83;
  size=1.85+.31*p.z;
`;
  const space = `
  vec3 p=attr.xyz;
  p.xz=rot(time*.11)*p.xz;
  p.yz=rot(.66+time*.06)*p.yz;
  p.xy=rot(time*.047)*p.xy;
  pos=p.xy*(.79+.128*p.z);
  alpha=.23+.77*smoothstep(-1.,.81,p.z);
  light=alpha;
  size=3.5+4.6*attr.w+1.7*p.z;
  warm=step(.94,attr.w);
`;
  const helix = `
  float u=attr.x, v=attr.y, t=time*.38;
  float a=2.1*tau*u+t+v*2.7;
  float r=.64+.15*cos(5.*u+t);
  pos=vec2((u-.5)*1.89,r*sin(a));
  light=.55+.44*cos(a);
  size=1.55+light;
  alpha=light*smoothstep(0.,.11,u)*smoothstep(0.,.11,1.-u);
  warm=step(.975,v);
`;
  const hoops = `
  float t=time*.22,a=attr.x*tau, v=attr.y;
  vec3 p=vec3(.87*cos(a),.72*sin(a),0.);
  p.yz=rot((v-.5)*3.42)*p.yz;
  p.xz=rot(t)*p.xz;
  p.xy=rot(.54)*p.xy;
  pos=p.xy*vec2(.86,1.04);
  alpha=.28+.51*(.5+p.z*.58);
  light=alpha+.24;
  size=1.48+p.z*.36;
  warm=step(.985,v);
`;
  const monogram = `
  float a=attr.z,b=attr.w;
  vec3 cloud=vec3(sin(a*49.),cos(b*67.),cos(a*27.+b*53.));
  cloud.xy=rot(time*.16)*cloud.xy;
  float f=smoothstep(.04,1.,scroll);
  pos=mix(cloud.xy*.81,attr.xy,f)+.013*vec2(cos(time+attr.y*4.),sin(time+attr.x*4.));
  light=.61+.46*cos(attr.x*4.-time*.75+attr.y*2.);
  alpha=.67+.33*f;
  size=2.8;
  warm=.9*step(.87,light)*step(.51,attr.x);
`;
  const plots = {
    hero: landscape,
    stars: chart,
    projects: cubes,
    opensource: space,
    experience: helix,
    about: hoops,
    contact: monogram,
  };

  function mesh(scene, mobile) {
    const data = [],
      lines = [];
    if (scene === "projects") {
      for (let k = 0; k < 9; k++)
        for (let axis = 0; axis < 3; axis++)
          for (let j = 0; j < 4; j++) {
            for (let n = 0; n <= 22; n++) {
              const p = [n / 22 - 0.5, (j % 2) - 0.5, Math.floor(j / 2) - 0.5].map((x) => x * 0.93);
              data.push(p[axis], p[(axis + 1) % 3], p[(axis + 2) % 3], k);
              const i = data.length / 4 - 1;
              if (n) lines.push(i - 1, i);
            }
          }
    } else if (scene === "opensource") {
      // Uniform Fibonacci sphere, connected to local neighbours in 3D.
      for (let i = 0; i < 116; i++) {
        const v = (i + 0.5) / 58 - 1,
          r = Math.sqrt(1 - v * v),
          a = i * 2.399963;
        const x = r * Math.cos(a),
          z = r * Math.sin(a);
        for (let j = 0; j < i; j++) {
          if ((data[j * 4] - x) ** 2 + (data[j * 4 + 1] - v) ** 2 + (data[j * 4 + 2] - z) ** 2 < 0.18)
            lines.push(j, i);
        }
        data.push(x, v, z, Math.abs(Math.cos(i * 33.7)) ** 6);
      }
    } else if (scene === "contact") {
      for (let y = 0; y < 51; y++)
        for (let x = 0; x < 116; x++) {
          const row = y / 50;
          const isA =
            Math.abs(x - 29) <= 8 + row * 22 && (Math.abs(x - 29) >= row * 22 - 6 || (y >= 30 && y < 38));
          const isX = Math.abs(Math.abs(x - 87) - Math.abs(row - 0.5) * 40) <= 9;
          if (isA || isX) data.push((x - 57.5) / 62, (25 - y) / 34, x / 115, row);
        }
    } else {
      const raw = document.querySelector(".stars-line")?.dataset.series;
      const series = raw ? raw.trim().split(/\s+/).map(Number) : [0, 0];
      const ceiling = Math.max(10, Math.ceil(Math.max(...series) / 10) * 10);
      const [nx, ny] =
        scene === "hero"
          ? mobile
            ? [116, 64]
            : [192, 96]
          : scene === "stars"
            ? [series.length - 1, 28]
            : [168, 34];
      for (let j = 0; j <= ny; j++)
        for (let i = 0; i <= nx; i++) {
          const n = data.length / 4;
          data.push(i / nx, j / ny, series[Math.round((i / nx) * (series.length - 1))] / ceiling, 0);
          if (
            i &&
            ((scene === "hero" && j % 8 === 0) ||
              (scene === "about" && j % 2 === 0) ||
              (scene === "experience" && j % 4 === 0))
          )
            lines.push(n - 1, n);
        }
    }
    return { data, lines };
  }
  function vector(gl, { scene, design, dark, mobile }) {
    const { data, lines } = mesh(scene, mobile);
    const vertex =
      uniforms +
      `
    attribute vec4 attr;
    varying vec4 ink;
    uniform float isLine;
    void main(){
      vec2 pos=vec2(0.);
      float size=2.,alpha=1.,light=1.,warm=0.;
      ${plots[scene]}
      vec3 deep=${shaderColor(design.colors.palette[0])};
      vec3 bright=${shaderColor(design.colors.palette[1])};
      vec3 white=${shaderColor(design.colors.palette[2])};
      vec3 cold=mix(mix(deep,bright,smoothstep(.18,.73,light)),white,smoothstep(.69,1.08,light));
      vec3 hot=${shaderColor(design.colors.palette[3])};
      float gain=${dark ? "1." : "1.18"};
      ink=vec4(mix(cold,hot,warm),min(1.,alpha*gain)*(isLine>.5?${scene === "opensource" ? ".52" : ".38"}:1.));
      gl_PointSize=max(1.,size*pixel*${mobile ? ".75" : "1."});
      gl_Position=vec4(pos,0.,1.);
    }`;
    const frag =
      uniforms +
      `
    varying vec4 ink;
    uniform float isLine;
    void main(){
      float fade=1.;
      if(isLine<.5)fade=1.-smoothstep(.27,.5,length(gl_PointCoord-.5));
      gl_FragColor=vec4(ink.rgb,ink.a*fade);
    }`;
    return drawProgram(gl, vertex, frag, data, 4, null, lines);
  }

  // A tiny virtual screen. The plasma field comes from the unmodified v3 bundle.
  // Palette reduction and Bayer dithering operate on pixels before scaling.
  const matrix = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const W = 240,
    H = 142;

  function rgb(hex) {
    const a = parseInt(hex.slice(1), 16);
    return [a >> 16, (a >> 8) & 255, a & 255, 255];
  }
  function glyph(x, y) {
    if (y < 0 || y >= 108) return false;
    // Chunky two-pixel stairs. The stem of A and left leg of X interlock.
    const d = Math.abs(x - 57);
    const slope = Math.floor(y / 6) * 2;
    const A = d < 22 + slope && (d >= slope - 4 || (y >= 66 && y < 84));
    const X = Math.abs(Math.abs(x - 170) - Math.floor(Math.abs(y - 53) / 6) * 4) < 19;
    return A || X;
  }
  function pixels({ canvas, config }) {
    const ctx = canvas.getContext("2d");
    const screen = document.createElement("canvas");
    screen.width = W;
    screen.height = H;
    const input = screen.getContext("2d", { willReadFrequently: true, alpha: false });
    const plasma = Demoscene.plasma(screen, {
      skin: "classic",
      surface: "preview",
      device: "desktop",
      config: {
        runtime: { autoStart: false, pixelRatio: 1, pauseWhenHidden: false },
        render: { resolution: 1, smoothing: false },
        field: {
          frequencies: [0.86, 1.12, 0.94, 1.54],
          amplitudes: [1, 0.66, 0.38, 1.4],
          phaseRates: [1, -0.7, 1.3, -1],
        },
        motion: { speed: 0.42, paletteCycleSpeed: 0 },
        appearance: config.design.mask,
      },
    });
    const pixels = document.createElement("canvas");
    pixels.width = W;
    pixels.height = H;
    const bitmap = pixels.getContext("2d");
    const image = bitmap.createImageData(W, H),
      ink = image.data;
    const front = [],
      back = rgb(config.design.colors.side);
    const key = rgb(config.design.colors.edge),
      shine = rgb(config.design.highlight);
    // Extrude a dark stepped block with a one-pixel highlight at the edge.
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4,
          u = x - 2,
          v = y - 10;
        if (glyph(u, v)) {
          if (!glyph(u, v - 1) || !glyph(u - 1, v)) ink.set(shine, i);
          else front.push(i);
          continue;
        }
        for (let depth = 0; depth <= 13; depth++) {
          if (
            glyph(u - depth, v - depth) ||
            glyph(u + 2 - depth, v - depth) ||
            glyph(u - depth, v + 2 - depth) ||
            glyph(u - 2 - depth, v - depth) ||
            glyph(u - depth, v - 2 - depth)
          ) {
            ink.set(depth < 4 ? key : back, i);
            break;
          }
        }
      }
    const ramp = config.design.colors.bitmap.map(rgb);
    return {
      render({ time }) {
        plasma.renderOnce(time * config.speed);
        const field = input.getImageData(0, 0, W, H).data;
        for (let k = 0; k < front.length; k++) {
          const i = front[k],
            idx = i >> 2;
          const threshold = matrix[((Math.floor(idx / W) & 3) << 2) + (idx & 3)] / 16;
          const level = ((field[i] / 255) * 1.16 - 0.08) * (ramp.length - 1);
          const color = ramp[Math.min(ramp.length - 1, Math.max(0, Math.floor(level + threshold)))];
          ink[i] = color[0];
          ink[i + 1] = color[1];
          ink[i + 2] = color[2];
          ink[i + 3] = 255;
        }
        bitmap.putImageData(image, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = false;
        const scale = Math.min(canvas.width / W, canvas.height / H);
        ctx.drawImage(
          pixels,
          (canvas.width - W * scale) / 2,
          (canvas.height - H * scale) / 2,
          W * scale,
          H * scale,
        );
      },
      destroy() {
        plasma.destroy();
      },
    };
  }

  function shaderColor(hex) {
    return (
      "vec3(" +
      rgb(hex)
        .slice(0, 3)
        .map((c) => (c / 255).toFixed(5))
        .join(",") +
      ")"
    );
  }

  // Match the public Demoscene controller methods for the custom renderers.
  // main.js alone decides which scenes may run, including on pause/resume.
  function animate(canvas, renderer, config) {
    let ticket = null,
      last = null,
      elapsed = 0;
    const interval = 1000 / config.maxFps;
    function tick(timestamp) {
      ticket = null;
      if (renderer.isAvailable && !renderer.isAvailable()) return;
      const gap = last === null ? 0 : timestamp - last;
      if (last === null || gap >= interval - 1) {
        const delta = Math.min(0.1, gap / 1000);
        elapsed += delta;
        renderer.render({ time: elapsed, delta });
        last = timestamp;
      }
      ticket = requestAnimationFrame(tick);
    }
    function stop() {
      if (ticket !== null) cancelAnimationFrame(ticket);
      ticket = null;
      last = null;
    }
    function resize(first = false) {
      const width = Math.max(1, Math.round(canvas.clientWidth * config.ratio));
      const height = Math.max(1, Math.round(canvas.clientHeight * config.ratio));
      if (canvas.width === width && canvas.height === height) return;
      canvas.width = width;
      canvas.height = height;
      if (!first && ticket === null) renderer.render({ time: elapsed, delta: 0 });
    }
    resize(true);
    const onResize = () => resize();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(onResize) : null;
    if (observer) observer.observe(canvas);
    else window.addEventListener("resize", onResize);
    return {
      start() {
        if (ticket === null) ticket = requestAnimationFrame(tick);
      },
      stop,
      renderOnce(time = 0) {
        stop();
        elapsed = time;
        renderer.render({ time, delta: 0 });
      },
      destroy() {
        stop();
        observer?.disconnect();
        window.removeEventListener("resize", onResize);
        renderer.destroy();
      },
      getStats() {
        return renderer.getStats?.() || { backend: "canvas2d" };
      },
    };
  }
  const classics = {
    stars: "starfield",
    projects: "rotozoom",
    opensource: "mandelbrot",
    experience: "copperBars",
    about: "tunnel",
    contact: "copperBars",
  };
  function classic(canvas, { scene, mobile, design, speed }) {
    const key = classics[scene];
    const extras = {
      starfield: { particles: { particleCount: mobile ? 95 : 182 } },
      rotozoom: { texture: { tiles: 1.75 }, motion: { rotationSpeed: 0.034, zoomAmplitude: 0.31 } },
      tunnel: {
        motion: { forwardSpeed: 0.24, rotationSpeed: 0.09, colorCycleSpeed: 0.06 },
        geometry: { angularFrequency: 5 },
      },
      copperBars: { shading: { barAlphaScale: 0.91 }, motion: { colorCycleSpeed: 0.069 } },
      mandelbrot: {
        camera: { minZoom: 260, maxZoom: 25000 },
        algorithm: { maxIterations: 120 },
        motion: { cycleSeconds: 126, startPhase: 0.28 },
      },
    }[key];
    const fx = window.Demoscene[key](canvas, {
      skin: "classic",
      device: mobile ? "mobile" : "desktop",
      surface: "preview",
      config: {
        ...extras,
        runtime: { autoStart: false, maxFps: mobile ? 22 : 30, pixelRatio: 1 },
        motion: { ...extras.motion, speed: speed * (key === "starfield" ? 0.34 : 0.62) },
        appearance: key === "mandelbrot" ? design.mandelbrot : design.common,
        render: {
          ...(key === "mandelbrot" ? { backend: "auto" } : {}),
          resolution: key === "starfield" ? 1 : key === "mandelbrot" ? 0.6 : 0.48,
          smoothing: false,
        },
      },
    });
    if (key === "mandelbrot" && fx.getStats().backend === "canvas2d") fx.staticOnly = true;
    return fx;
  }

  function frameUrl(look, scene, tone) {
    return 'url("assets/skins/' + look + "-" + scene + "-" + tone + '.webp")';
  }

  function showStill(canvas, { look, scene, dark }) {
    const frame = canvas.parentElement;
    // Only WebGL drawings and the raster cover need a pre-rendered frame.
    if (scene !== "hero" && (look === "raster" || (look === "chrome" && scene === "stars"))) return;
    frame.style.setProperty("--still", frameUrl(look, scene, dark ? "dark" : "light"));
    frame.classList.add("poster");
    canvas.dataset.backend = "still";
  }

  function factory(canvas, { config }) {
    const { scene, look } = config;
    const poster = () => showStill(canvas, config);
    canvas.parentElement.classList.remove("poster");
    let fx;
    try {
      if ((look === "chrome" && scene === "stars") || (look === "raster" && scene !== "hero")) {
        fx = classic(canvas, config);
      } else {
        const renderer =
          look === "raster"
            ? pixels({ canvas, config })
            : stage(look === "chrome" ? chrome : vector, canvas, config, poster);
        fx = animate(canvas, renderer, config);
      }
      return fx;
    } catch (error) {
      fx?.destroy();
      if (error.message !== "no-gpu") console.warn("Static scene:", scene, error.message);
      poster();
      return { staticOnly: true, renderOnce() {}, destroy() {}, stop() {}, start() {} };
    }
  }

  function definitions(dark, mobile, reduced, speed) {
    const look = root.dataset.skin;
    const paper = getComputedStyle(root).getPropertyValue("--page").trim();
    const design = window.PortfolioEffectSkins.forDesign(look, dark ? "dark" : "light", paper);
    return slots.map(({ scene, canvas }) => {
      const ratio = look === "raster" ? 1 : Math.min(1.8, window.devicePixelRatio || 1);
      const maxFps = look === "raster" ? 24 : mobile ? 30 : scene === "hero" ? 60 : 30;
      return {
        name: look + "-" + scene,
        selector: "#" + canvas.id,
        factory,
        surface: "preview",
        staticOnly: reduced,
        options: { look, scene, dark, mobile, reduced, speed, ratio, maxFps, design },
      };
    });
  }

  window.PortfolioSkins = Object.freeze({ layout, definitions, rememberPlace });
})();
