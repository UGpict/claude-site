(function(){let e=document.createElement(`link`).relList;if(e&&e.supports&&e.supports(`modulepreload`))return;for(let e of document.querySelectorAll(`link[rel="modulepreload"]`))t(e);new MutationObserver(e=>{for(let n of e)if(n.type===`childList`)for(let e of n.addedNodes)e.tagName===`LINK`&&e.rel===`modulepreload`&&t(e)}).observe(document,{childList:!0,subtree:!0});function t(e){var t;if(e.ep)return;e.ep=!0;let n=(t={},e.integrity&&(t.integrity=e.integrity),e.referrerPolicy&&(t.referrerPolicy=e.referrerPolicy),t.credentials=e.crossOrigin===`use-credentials`?`include`:e.crossOrigin===`anonymous`?`omit`:`same-origin`,t);fetch(e.href,n).catch(()=>{})}})();var x={gensPerSecond:5,gensPerSecondReduced:2,maxGensPerFrame:2,maxCells:14400,cssPxPerCell:36,ageCap:65535,deadCap:255},C={initialCount:14,warmupGens:60,clearRadius:4},nn={baseSeconds:10,streakSeconds:1.4,streakLengthCells:30},E={maxPlantsPerSecond:4,tapSlop:10,tapMs:400,idleSeconds:8,hintDelaySeconds:3},i={rippleSeconds:1.5,rippleSpeed:220,rippleWidth:34,rippleDistort:7,rippleLight:.05,maxRipples:8,wakePoints:48,wakeSpacing:12,wakeSeconds:1.6,wakeRadius:22,wakeLight:.18,wakePush:26,wakePushRadius:70,tideLight:.16},a={clusterReach:2,maxClusterCells:80,scanEveryGens:5,hitMouse:16,hitTouch:28,pulseSeconds:3,nameSeconds:2.5,flyMs:1300,guarantee:{beaconAfterSeconds:180,lwssAfterSeconds:240,lwssAfterCollected:10,pulsarAfterSeconds:360,pulsarAfterCollected:11,repeatSeconds:40,clearBeacon:6,clearLwss:6,clearPulsar:12}},o={pullStart:.4,pullEnd:6.5,lifeStart:6,lineAt:8.5,choiceAt:11.5,genSeconds:.5,pitchPx:7,outerCols:261,outerRows:161,lattice:10,latticeJitter:2,lightJitter:.3,fill:.7,otherKinds:[1,2,4,5,6,7,8,9,10]},s={master:.5,droneHz:[55,82.41],droneGain:.22,droneCutoff:420,droneBreathHz:.07,baseHz:220,noteGain:.18,noteSeconds:2.4},c={targetDesktop:60,targetTouch:30,windowSeconds:2,tolerance:.9,settleSeconds:1,levels:[{resolution:1,particles:1,blur:2},{resolution:.75,particles:1,blur:2},{resolution:.5,particles:1,blur:2},{resolution:.5,particles:.5,blur:2},{resolution:.5,particles:0,blur:2},{resolution:.5,particles:0,blur:1}]},l={key:`yakou:state`,version:1,everySeconds:30,restoredAge:150},u={ignoreHeightFraction:.2},d={maxPixelRatio:2,pointScale:.5,bloomScale:.25,jitter:.15,birthSeconds:.2,deathSeconds:1.2,spriteRadius:2.4,coreSharpness:12,pointGain:.6,afterglowGain:.55,bloomGain:1.4,waterLight:.35,caustics:.035,dither:1.5,particles:[.6,.35],fallbackAlpha:.5,exposure:1.15},f={seaDeep:`#02060F`,seaSurface:`#071A2E`,newborn:`#F2FBFF`,young:`#5FD9F2`,mature:`#4FCF9A`,elder:`#F0C36A`,afterglow:`#1B4F8F`,text:`#E6EEF5`,ageKnots:[.3,2,10,20,150,300]},p=class e{w;h;cells;age;dead;generation=0;births=0;next;constructor(e,t){this.w=e,this.h=t;let n=e*t;this.cells=new Uint8Array(n),this.next=new Uint8Array(n),this.age=new Uint16Array(n),this.dead=new Uint8Array(n).fill(x.deadCap)}index(e,t){let n=this.w,r=this.h;return(t%r+r)%r*n+(e%n+n)%n}get(e,t){return this.cells[this.index(e,t)]??0}set(e,t,n){let r=this.index(e,t),i=this.cells[r]===1;this.cells[r]=+!!n,n&&!i&&(this.age[r]=0,this.dead[r]=0),!n&&i&&(this.dead[r]=1)}population(){let e=0,t=this.cells;for(let n=0;n<t.length;n++)e+=t[n];return e}step(){let{w:e,h:t,cells:n,next:r,age:i,dead:a}=this,o=x.ageCap,s=x.deadCap,c=0;for(let l=0;l<t;l++){let u=(l+t-1)%t*e,d=l*e,f=(l+1)%t*e;for(let t=0;t<e;t++){let l=t===0?e-1:t-1,p=t===e-1?0:t+1,m=n[u+l]+n[u+t]+n[u+p]+n[d+l]+n[d+p]+n[f+l]+n[f+t]+n[f+p],h=d+t,g=n[h],_=+(m===3||m===2&&g===1);if(r[h]=_,_){if(g){let e=i[h];e<o&&(i[h]=e+1)}else i[h]=0,a[h]=0,c++}else if(g)a[h]=1;else{let e=a[h];e<s&&(a[h]=e+1)}}}this.next=n,this.cells=r,this.births=c,this.generation++}static resizedFrom(t,n,r){let i=new e(n,r),a=Math.floor((n-t.w)/2),o=Math.floor((r-t.h)/2);for(let e=0;e<t.h;e++){let s=e+o;if(!(s<0||s>=r))for(let r=0;r<t.w;r++){let o=r+a;if(o<0||o>=n)continue;let c=e*t.w+r,l=s*n+o;i.cells[l]=t.cells[c],i.age[l]=t.age[c],i.dead[l]=t.dead[c]}}return i.generation=t.generation,i}};function m(e,t){let n=Math.max(1,Math.min(x.maxCells,Math.floor(e*t/x.cssPxPerCell))),r=Math.sqrt(e*t/n),i=Math.max(8,Math.round(e/r)),a=Math.max(8,Math.round(t/r));for(;i*a>x.maxCells;)i>=a?i--:a--;return{cols:i,rows:a,cell:Math.max(e/i,t/a)}}function h(e){let t=[];return e.forEach((e,n)=>{for(let r=0;r<e.length;r++)e[r]===`O`&&t.push([r,n])}),t}function g(e,t){return _(e.map(([e,n])=>{let r=e,i=n;t&4&&(r=-r);for(let e=0;e<(t&3);e++){let e=r;r=-i,i=e}return[r,i]}))}function _(e){let t=1/0,n=1/0;for(let[r,i]of e)r<t&&(t=r),i<n&&(n=i);return e.map(([e,r])=>[e-t,r-n])}function v(e){let t=0,n=0;for(let[r,i]of e)r+1>t&&(t=r+1),i+1>n&&(n=i+1);return{w:t,h:n}}var y={R:h([`.OO`,`OO.`,`.O.`]),Pi:h([`OOO`,`O.O`,`O.O`]),B:h([`O.OO`,`OOO.`,`.O..`])},ee=[`R`,`Pi`,`B`],te=[`R`,`Pi`];function b(e,t,n,r,i,a){let o=g(t,i),{w:s,h:c}=v(o);a>0&&function(e,t,n,r){let i=r*r;for(let a=-r;a<=r;a++)for(let o=-r;o<=r;o++)o*o+a*a<=i&&e.set(t+o,n+a,!1)}(e,n,r,a);let l=n-Math.floor(s/2),u=r-Math.floor(c/2);for(let[t,n]of o)e.set(l+t,u+n,!0)}function ne(e,t,n){b(e,y[n[t.int(n.length)]],t.int(e.w),t.int(e.h),t.int(8),C.clearRadius)}function re(e,t){for(let n=0;n<C.initialCount;n++)ne(e,t,ee);for(let t=0;t<C.warmupGens;t++)e.step()}function ie(e){return nn.baseSeconds*Math.max(1,x.maxCells/e)}var e=class{rng;elapsed=0;runs=[];queue=[];constructor(e){this.rng=e}carry(e){this.queue.push(e)}update(e,t){let n=[];this.elapsed+=e;let r=ie(t.w*t.h);this.elapsed>=r&&(this.elapsed-=r,this.launch(this.queue.shift()??this.randomCargo(t)));for(let r=this.runs.length-1;r>=0;r--){let i=this.runs[r];if(i.t+=e,i.t>=nn.streakSeconds){let e=i.cargo;b(t,e.cells,e.x,e.y,e.o,e.clearRadius),n.push(e),this.runs.splice(r,1)}}return n}launch(e){let t=this.rng.next()*Math.PI*2,n=nn.streakLengthCells;this.runs.push({cargo:e,fromX:e.x-Math.cos(t)*n,fromY:e.y-Math.sin(t)*n,t:0})}randomCargo(e){return{cells:y[ee[this.rng.int(ee.length)]],x:this.rng.int(e.w),y:this.rng.int(e.h),o:this.rng.int(8),clearRadius:C.clearRadius}}};function ae(e,t,n){let r=(t,n)=>{let r=e.createShader(t);if(!r)throw Error(`createShader failed`);if(e.shaderSource(r,n),e.compileShader(r),!e.getShaderParameter(r,e.COMPILE_STATUS)&&!e.isContextLost())throw Error(`shader: ${e.getShaderInfoLog(r)??``}`);return r},i=e.createProgram();if(!i)throw Error(`createProgram failed`);if(e.attachShader(i,r(e.VERTEX_SHADER,t)),e.attachShader(i,r(e.FRAGMENT_SHADER,n)),e.linkProgram(i),!e.getProgramParameter(i,e.LINK_STATUS)&&!e.isContextLost())throw Error(`link: ${e.getProgramInfoLog(i)??``}`);return i}function oe(e,t,n){let r={};for(let i of n)r[i]=e.getUniformLocation(t,i);return r}function se(e,t,n,r){let i=e.createTexture(),a=e.createFramebuffer();if(!i||!a)throw Error(`target alloc failed`);return e.bindTexture(e.TEXTURE_2D,i),r?e.texImage2D(e.TEXTURE_2D,0,e.RGBA16F,t,n,0,e.RGBA,e.HALF_FLOAT,null):e.texImage2D(e.TEXTURE_2D,0,e.RGBA8,t,n,0,e.RGBA,e.UNSIGNED_BYTE,null),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),e.bindFramebuffer(e.FRAMEBUFFER,a),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,i,0),e.bindFramebuffer(e.FRAMEBUFFER,null),{fb:a,tex:i,w:t,h:n}}function ce(e,t){t&&(e.deleteFramebuffer(t.fb),e.deleteTexture(t.tex))}function S(e){let t=parseInt(e.slice(1),16);return[(t>>16&255)/255,(t>>8&255)/255,(t&255)/255]}var le=`#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`,ue=`#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uTexel; // 1 / source size
in vec2 vUv;
out vec4 o;
void main() {
  vec2 d = uTexel;
  o = 0.25 * (texture(uSrc, vUv + vec2(-d.x, -d.y)) + texture(uSrc, vUv + vec2(d.x, -d.y))
            + texture(uSrc, vUv + vec2(-d.x, d.y)) + texture(uSrc, vUv + vec2(d.x, d.y)));
}
`,de=`#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uDir; // texel step along one axis
in vec2 vUv;
out vec4 o;
void main() {
  // 9-tap gaussian folded into 5 bilinear fetches
  vec4 c = texture(uSrc, vUv) * 0.2270270;
  c += (texture(uSrc, vUv + uDir * 1.3846154) + texture(uSrc, vUv - uDir * 1.3846154)) * 0.3162162;
  c += (texture(uSrc, vUv + uDir * 3.2307692) + texture(uSrc, vUv - uDir * 3.2307692)) * 0.0702703;
  o = c;
}
`,et=i.maxRipples,tt=i.wakePoints,nt=`#version 300 es
precision highp float;
#define MAX_RIPPLES ${et}
#define MAX_WAKE ${tt}
#define MAX_STREAKS 4
uniform sampler2D uPoints, uBloom;
uniform vec2 uRes;      // device px
uniform vec2 uCss;      // css px
uniform float uTime;
uniform float uAspect;
uniform vec3 uDeep, uSurface;
uniform float uBloomGain, uWaterLight, uCaustics, uDither, uExposure;
uniform vec2 uParticles;
// effects, all in css px with a top-left origin
uniform vec4 uRipple[MAX_RIPPLES];   // x, y, age 0..1 (>1 off), unused
uniform vec4 uRippleK;               // speed px/s, width px, distort px, light
uniform float uRippleSeconds;
uniform vec4 uWake[MAX_WAKE];        // x, y, dir x, dir y
uniform float uWakeAge[MAX_WAKE];    // 0..1 (>1 off)
uniform vec4 uWakeK;                 // light radius, light, push px, push radius
uniform vec4 uStreak[MAX_STREAKS];   // from x, y, to x, y
uniform float uStreakP[MAX_STREAKS]; // progress 0..1 (<0 off)
uniform float uStreakLight;
in vec2 vUv;
out vec4 o;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}

float caustic(vec2 p, float t) {
  vec2 q = p;
  float v = 0.0;
  for (int i = 0; i < 3; i++) {
    q += vec2(sin(q.y * 1.7 + t * 0.31), cos(q.x * 1.3 - t * 0.23)) * 0.55;
    v += pow(abs(sin(q.x + q.y)), 10.0);
  }
  return v / 3.0;
}

// drifting motes: one candidate per cell of a jittered grid
float motes(vec2 p, float density, float radius) {
  vec2 id = floor(p);
  float m = 0.0;
  for (int y = -1; y <= 1; y++)
  for (int x = -1; x <= 1; x++) {
    vec2 cid = id + vec2(x, y);
    vec2 h = hash2(cid);
    if (h.x > density) continue;
    vec2 c = cid + 0.2 + 0.6 * hash2(cid + 7.1);
    float d = length(p - c);
    m += smoothstep(radius, 0.0, d) * (0.5 + 0.5 * h.y);
  }
  return m;
}

float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
  return length(p - a - ab * t);
}

void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uCss;

  // ripples: refraction offset plus a faint ring of light
  vec2 offset = vec2(0.0);
  float ring = 0.0;
  for (int i = 0; i < MAX_RIPPLES; i++) {
    vec4 r = uRipple[i];
    if (r.z > 1.0) continue;
    float radius = r.z * uRippleSeconds * uRippleK.x;
    vec2 d = px - r.xy;
    float dist = length(d);
    float k = (dist - radius) / uRippleK.y;
    if (abs(k) > 1.0) continue;
    float fade = (1.0 - r.z) * (1.0 - r.z);
    float wave = sin(k * 3.14159) * (1.0 - k * k);
    offset += (d / max(dist, 1.0)) * wave * uRippleK.z * fade;
    ring += (1.0 - k * k) * fade;
  }

  // wake: light along the drag, and a push that carries the motes
  float wake = 0.0;
  vec2 push = vec2(0.0);
  for (int i = 0; i < MAX_WAKE; i++) {
    float a = uWakeAge[i];
    if (a > 1.0) continue;
    vec4 w = uWake[i];
    vec2 d = px - w.xy;
    float f = 1.0 - a;
    wake += exp(-dot(d, d) / (uWakeK.x * uWakeK.x)) * f * f;
    push += w.zw * exp(-dot(d, d) / (uWakeK.w * uWakeK.w)) * f;
  }

  // tide streaks: a faint comet whose tail trails the head
  float streak = 0.0;
  for (int i = 0; i < MAX_STREAKS; i++) {
    float p = uStreakP[i];
    if (p < 0.0) continue;
    vec4 s = uStreak[i];
    vec2 head = mix(s.xy, s.zw, p);
    vec2 tail = mix(s.xy, s.zw, max(0.0, p - 0.45));
    float d = segDist(px, tail, head);
    float along = clamp(dot(px - tail, head - tail) / max(dot(head - tail, head - tail), 1e-4), 0.0, 1.0);
    streak += exp(-d * d / 30.0) * along * smoothstep(1.0, 0.85, p) * smoothstep(0.0, 0.1, p);
  }

  vec2 uv = vUv + vec2(offset.x, -offset.y) / uCss;
  float depth = 1.0 - vUv.y;
  vec3 sea = mix(uSurface, uDeep, smoothstep(0.0, 1.0, depth));

  vec3 pts = texture(uPoints, uv).rgb;
  vec3 bloom = texture(uBloom, uv).rgb;
  float lum = dot(bloom, vec3(0.3, 0.5, 0.2));

  vec2 wp = vec2(uv.x * uAspect, uv.y);
  float c = caustic(wp * 6.0, uTime) * uCaustics * (0.35 + 0.65 * uv.y);

  float t = uTime;
  vec2 pushUv = vec2(-push.x, push.y) * uWakeK.z / uCss.y;
  float far = motes((wp + pushUv * 0.5) * 38.0 + vec2(t * 0.15, t * 0.05), uParticles.x, 0.09);
  float near = motes((wp + pushUv) * 17.0 + vec2(t * 0.35, -t * 0.12) + vec2(sin(t * 0.2 + uv.y * 3.0) * 0.4, 0.0), uParticles.y, 0.12);
  vec3 moteTint = mix(vec3(0.35, 0.55, 0.75), bloom / max(lum, 1e-3), clamp(lum * 4.0, 0.0, 0.8));
  float fxLight = ring * uRippleK.w + wake * uWakeK.y + streak * uStreakLight;
  vec3 motesCol = moteTint * (far * 0.6 + near) * (0.025 + lum * 1.6 + fxLight * 2.0);

  vec3 water = sea * (1.0 + c * 6.0) + bloom * uWaterLight + motesCol;
  vec3 light = pts + bloom * uBloomGain + vec3(0.45, 0.8, 0.95) * fxLight;
  // tone-map on the brightest channel so dense light keeps its hue instead of turning white
  float peak = max(max(light.r, light.g), light.b);
  vec3 mapped = light * ((1.0 - exp(-peak * uExposure)) / max(peak, 1e-4));
  vec3 col = water + mapped;

  col += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * (uDither / 255.0);
  o = vec4(col, 1.0);
}
`,rt=class{gl;down;blur;uDown;uBlur;vao;iterations=2;constructor(e){this.gl=e,this.down=ae(e,le,ue),this.blur=ae(e,le,de),this.uDown=oe(e,this.down,[`uSrc`,`uTexel`]),this.uBlur=oe(e,this.blur,[`uSrc`,`uDir`]);let t=e.createVertexArray();if(!t)throw Error(`bloom alloc failed`);this.vao=t}draw(e,t,n){let r=this.gl;r.bindVertexArray(this.vao),r.activeTexture(r.TEXTURE0),r.useProgram(this.down),r.bindFramebuffer(r.FRAMEBUFFER,t.fb),r.viewport(0,0,t.w,t.h),r.bindTexture(r.TEXTURE_2D,e.tex),r.uniform1i(this.uDown.uSrc,0),r.uniform2f(this.uDown.uTexel,1/e.w,1/e.h),r.drawArrays(r.TRIANGLES,0,3),r.useProgram(this.blur),r.uniform1i(this.uBlur.uSrc,0);for(let e=0;e<this.iterations;e++){let i=1+e;r.bindFramebuffer(r.FRAMEBUFFER,n.fb),r.bindTexture(r.TEXTURE_2D,t.tex),r.uniform2f(this.uBlur.uDir,i/t.w,0),r.drawArrays(r.TRIANGLES,0,3),r.bindFramebuffer(r.FRAMEBUFFER,t.fb),r.bindTexture(r.TEXTURE_2D,n.tex),r.uniform2f(this.uBlur.uDir,0,i/t.h),r.drawArrays(r.TRIANGLES,0,3)}r.bindVertexArray(null)}dispose(){this.gl.deleteProgram(this.down),this.gl.deleteProgram(this.blur),this.gl.deleteVertexArray(this.vao)}},it=class{gl;prog;u;vao;particleScale=1;ripple=new Float32Array(et*4);wake=new Float32Array(tt*4);wakeAge=new Float32Array(tt);streak=new Float32Array(16);streakP=new Float32Array(4);constructor(e){this.gl=e,this.prog=ae(e,le,nt),this.u=oe(e,this.prog,[`uPoints`,`uBloom`,`uRes`,`uTime`,`uAspect`,`uDeep`,`uSurface`,`uBloomGain`,`uWaterLight`,`uCaustics`,`uDither`,`uExposure`,`uParticles`,`uCss`,`uRipple`,`uRippleK`,`uRippleSeconds`,`uWake`,`uWakeAge`,`uWakeK`,`uStreak`,`uStreakP`,`uStreakLight`]);let t=e.createVertexArray();if(!t)throw Error(`composite alloc failed`);this.vao=t}draw(e,t,n,r,i,a,o,s){let c=this.gl,l=this.u;c.bindFramebuffer(c.FRAMEBUFFER,null),c.viewport(0,0,n,r),c.useProgram(this.prog),c.activeTexture(c.TEXTURE0),c.bindTexture(c.TEXTURE_2D,e.tex),c.uniform1i(l.uPoints,0),c.activeTexture(c.TEXTURE1),c.bindTexture(c.TEXTURE_2D,t.tex),c.uniform1i(l.uBloom,1),c.uniform2f(l.uRes,n,r),c.uniform1f(l.uTime,o),c.uniform1f(l.uAspect,n/r),c.uniform3fv(l.uDeep,S(f.seaDeep)),c.uniform3fv(l.uSurface,S(f.seaSurface)),c.uniform1f(l.uBloomGain,d.bloomGain),c.uniform1f(l.uWaterLight,d.waterLight),c.uniform1f(l.uCaustics,d.caustics),c.uniform1f(l.uDither,d.dither),c.uniform1f(l.uExposure,d.exposure),c.uniform2f(l.uParticles,d.particles[0]*this.particleScale,d.particles[1]*this.particleScale),c.uniform2f(l.uCss,i,a),this.effects(s,o),c.bindVertexArray(this.vao),c.drawArrays(c.TRIANGLES,0,3),c.bindVertexArray(null),c.activeTexture(c.TEXTURE0)}effects(e,t){let n=this.gl,r=this.u;this.ripple.fill(0);for(let n=0;n<et;n++){let r=e.ripples[n];this.ripple[n*4+2]=r?(t-r.t0)/i.rippleSeconds:2,r&&(this.ripple[n*4]=r.x,this.ripple[n*4+1]=r.y)}n.uniform4fv(r.uRipple,this.ripple),n.uniform4f(r.uRippleK,i.rippleSpeed,i.rippleWidth,e.distort?i.rippleDistort:0,i.rippleLight),n.uniform1f(r.uRippleSeconds,i.rippleSeconds);for(let n=0;n<tt;n++){let r=e.wake[n];this.wakeAge[n]=r?(t-r.t0)/i.wakeSeconds:2,r&&this.wake.set([r.x,r.y,r.dx,r.dy],n*4)}n.uniform4fv(r.uWake,this.wake),n.uniform1fv(r.uWakeAge,this.wakeAge),n.uniform4f(r.uWakeK,i.wakeRadius,i.wakeLight,i.wakePush,i.wakePushRadius);for(let t=0;t<4;t++){let n=e.streaks[t];this.streakP[t]=n?n.p:-1,n&&this.streak.set([n.x0,n.y0,n.x1,n.y1],t*4)}n.uniform4fv(r.uStreak,this.streak),n.uniform1fv(r.uStreakP,this.streakP),n.uniform1f(r.uStreakLight,i.tideLight)}dispose(){this.gl.deleteProgram(this.prog),this.gl.deleteVertexArray(this.vao)}},at=`#version 300 es
precision highp float;
precision highp int;

uniform vec3 uNewborn, uYoung, uMature, uElder;
uniform vec4 uAgeKnots0; // newborn end, young start, young end, mature start
uniform vec2 uAgeKnots1; // mature end, elder start

vec3 ageColor(float a) {
  vec3 c = mix(uNewborn, uYoung, smoothstep(uAgeKnots0.x, uAgeKnots0.y, a));
  c = mix(c, uMature, smoothstep(uAgeKnots0.z, uAgeKnots0.w, a));
  c = mix(c, uElder, smoothstep(uAgeKnots1.x, uAgeKnots1.y, a));
  return c;
}

// age is packed into 8 bits: 0..127 exact, 128..300 squeezed into 128..254, 255 = beyond
float decodeAge(float g) {
  return g < 127.5 ? g : (g > 254.5 ? 400.0 : 128.0 + (g - 128.0) * 172.0 / 126.0);
}

vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}

uniform sampler2D uState;
uniform ivec2 uGrid;
uniform vec2 uView;     // css px
uniform vec2 uOffset;   // css px, grid origin
uniform float uCell;    // css px
uniform float uPhase;   // seconds since the last generation
uniform float uGenPeriod;
uniform float uBirth, uDeath, uJitter, uRadius, uGain, uAfterGain;
uniform vec3 uAfterglow;
uniform float uPulse;    // 0..1, slow breathing for undiscovered creatures
in vec2 aCorner;
out vec2 vUv;
out vec3 vColor;

void hide() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vUv = vec2(0.0); vColor = vec3(0.0); }

void main() {
  ivec2 c = ivec2(gl_InstanceID % uGrid.x, gl_InstanceID / uGrid.x);
  vec4 s = texelFetch(uState, c, 0);
  float age = decodeAge(floor(s.g * 255.0 + 0.5));
  float dead = floor(s.b * 255.0 + 0.5);
  vec3 col;
  float intensity, size;
  if (s.r > 0.5) {
    float a = age + min(uPhase / uGenPeriod, 1.0);
    col = ageColor(a);
    float swell = age < 0.5 ? smoothstep(0.0, uBirth, uPhase) : 1.0;
    size = mix(0.35, 1.0, swell);
    intensity = uGain * mix(0.5, 1.0, swell);
    // undiscovered creatures: the outline of light breathes (4.5)
    float mark = s.a * uPulse;
    intensity *= 1.0 + mark * 1.1;
    size *= 1.0 + mark * 0.35;
    col = mix(col, vec3(0.95, 0.99, 1.0), mark * 0.25);
  } else {
    if (dead > 250.0) { hide(); return; }
    float td = (dead - 1.0) * uGenPeriod + uPhase;
    float k = td / uDeath;
    if (k >= 1.0) { hide(); return; }
    // sink: lose the age colour first, then settle into the deep blue afterglow
    col = mix(ageColor(age), uAfterglow, smoothstep(0.0, 0.4, k));
    float f = 1.0 - k;
    intensity = uAfterGain * f * f;
    size = mix(1.0, 0.8, k);
  }
  vec2 j = (hash2(vec2(c)) - 0.5) * 2.0 * uJitter;
  vec2 centre = uOffset + (vec2(c) + 0.5 + j) * uCell;
  vec2 p = centre + aCorner * uCell * uRadius * size;
  vec2 clip = p / uView * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  vUv = aCorner;
  vColor = col * intensity;
}
`,ot=`#version 300 es
precision highp float;
uniform float uSharp;
in vec2 vUv;
in vec3 vColor;
out vec4 o;
void main() {
  float d2 = dot(vUv, vUv);
  if (d2 > 1.0) discard;
  float edge = 1.0 - d2;
  float core = exp(-d2 * uSharp);
  float halo = exp(-d2 * 2.5) * 0.18;
  o = vec4(vColor * (core + halo) * edge, 1.0);
}
`,st=class{gl;prog;u;vao;buf;constructor(e){this.gl=e,this.prog=ae(e,at,ot),this.u=oe(e,this.prog,[`uState`,`uGrid`,`uView`,`uOffset`,`uCell`,`uPhase`,`uGenPeriod`,`uBirth`,`uDeath`,`uJitter`,`uRadius`,`uGain`,`uAfterGain`,`uAfterglow`,`uSharp`,`uNewborn`,`uYoung`,`uMature`,`uElder`,`uAgeKnots0`,`uAgeKnots1`,`uPulse`]);let t=e.createVertexArray(),n=e.createBuffer();if(!t||!n)throw Error(`points alloc failed`);this.vao=t,this.buf=n,e.bindVertexArray(t),e.bindBuffer(e.ARRAY_BUFFER,n),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),e.STATIC_DRAW);let r=e.getAttribLocation(this.prog,`aCorner`);e.enableVertexAttribArray(r),e.vertexAttribPointer(r,2,e.FLOAT,!1,0,0),e.bindVertexArray(null)}draw(e,t,n,r,i,a){let o=this.gl,s=this.u;o.bindFramebuffer(o.FRAMEBUFFER,e.fb),o.viewport(0,0,e.w,e.h),o.clearColor(0,0,0,0),o.clear(o.COLOR_BUFFER_BIT),o.enable(o.BLEND),o.blendFunc(o.ONE,o.ONE),o.useProgram(this.prog),o.activeTexture(o.TEXTURE0),o.bindTexture(o.TEXTURE_2D,t),o.uniform1i(s.uState,0),o.uniform2i(s.uGrid,n.cols,n.rows),o.uniform2f(s.uView,n.cssW,n.cssH),o.uniform2f(s.uOffset,n.offsetX,n.offsetY),o.uniform1f(s.uCell,n.cell),o.uniform1f(s.uPhase,r),o.uniform1f(s.uGenPeriod,i),o.uniform1f(s.uBirth,d.birthSeconds),o.uniform1f(s.uDeath,d.deathSeconds),o.uniform1f(s.uJitter,d.jitter),o.uniform1f(s.uRadius,d.spriteRadius),o.uniform1f(s.uGain,d.pointGain),o.uniform1f(s.uAfterGain,d.afterglowGain),o.uniform1f(s.uSharp,d.coreSharpness),o.uniform1f(s.uPulse,a),o.uniform3fv(s.uAfterglow,S(f.afterglow)),o.uniform3fv(s.uNewborn,S(f.newborn)),o.uniform3fv(s.uYoung,S(f.young)),o.uniform3fv(s.uMature,S(f.mature)),o.uniform3fv(s.uElder,S(f.elder));let c=f.ageKnots;o.uniform4f(s.uAgeKnots0,c[0],c[1],c[2],c[3]),o.uniform2f(s.uAgeKnots1,c[4],c[5]),o.bindVertexArray(this.vao),o.drawArraysInstanced(o.TRIANGLE_STRIP,0,4,n.cols*n.rows),o.bindVertexArray(null),o.disable(o.BLEND)}dispose(){this.gl.deleteProgram(this.prog),this.gl.deleteVertexArray(this.vao),this.gl.deleteBuffer(this.buf)}};function ct(e){return e<128?e:e>300?255:128+Math.round((e-128)*126/172)}var lt=class{canvas;kind=`webgl2`;gl;float=!1;points;bloom;composite;state=null;tPoints=null;tA=null;tB=null;view=null;buf=new Uint8Array;last=null;marks=null;devW=1;devH=1;lost=!1;constructor(e,t){this.canvas=e,this.gl=t,this.init(),e.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),this.lost=!0}),e.addEventListener(`webglcontextrestored`,()=>{this.lost=!1,this.state=null,this.tPoints=null,this.tA=null,this.tB=null,this.init(),this.resize(this.devW,this.devH),this.view&&this.setGrid(this.view),this.last&&this.upload(this.last,this.marks)})}quality={particles:1,blur:2};setQuality(e,t){this.quality={particles:e,blur:t},this.composite.particleScale=e,this.bloom.iterations=t}init(){let e=this.gl;this.float=function(e){if(!e.getExtension(`EXT_color_buffer_float`))return!1;let t=se(e,4,4,!0);e.bindFramebuffer(e.FRAMEBUFFER,t.fb);let n=e.checkFramebufferStatus(e.FRAMEBUFFER)===e.FRAMEBUFFER_COMPLETE;return e.bindFramebuffer(e.FRAMEBUFFER,null),ce(e,t),n}(e),this.kind=this.float?`webgl2 (half float)`:`webgl2 (8-bit)`,this.points=new st(e),this.bloom=new rt(e),this.composite=new it(e),this.composite.particleScale=this.quality?.particles??1,this.bloom.iterations=this.quality?.blur??2}resize(e,t){if(this.devW=e,this.devH=t,this.lost)return;let n=this.gl;ce(n,this.tPoints),ce(n,this.tA),ce(n,this.tB);let r=Math.max(1,Math.round(e*d.pointScale)),i=Math.max(1,Math.round(t*d.pointScale)),a=Math.max(1,Math.round(e*d.bloomScale)),o=Math.max(1,Math.round(t*d.bloomScale));this.tPoints=se(n,r,i,this.float),this.tA=se(n,a,o,this.float),this.tB=se(n,a,o,this.float)}setGrid(e){if(this.view=e,this.lost)return;let t=this.gl;this.state&&t.deleteTexture(this.state);let n=t.createTexture();n&&(t.bindTexture(t.TEXTURE_2D,n),t.texImage2D(t.TEXTURE_2D,0,t.RGBA8,e.cols,e.rows,0,t.RGBA,t.UNSIGNED_BYTE,null),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.NEAREST),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.NEAREST),this.state=n,this.buf=new Uint8Array(e.cols*e.rows*4))}upload(e,t=null){if(this.last=e,this.marks=t,this.lost||!this.state||!this.view||e.w!==this.view.cols||e.h!==this.view.rows)return;let n=this.gl;(function(e,t,n){let r=e.w*e.h,{cells:i,age:a,dead:o}=e;for(let e=0,s=0;e<r;e++,s+=4)t[s]=i[e]?255:0,t[s+1]=ct(a[e]),t[s+2]=o[e],t[s+3]=n&&n.length===r?n[e]:0;return t})(e,this.buf,t),n.bindTexture(n.TEXTURE_2D,this.state),n.pixelStorei(n.UNPACK_ALIGNMENT,1),n.texSubImage2D(n.TEXTURE_2D,0,0,0,e.w,e.h,n.RGBA,n.UNSIGNED_BYTE,this.buf)}draw(e,t,n,r){!this.lost&&this.state&&this.view&&this.tPoints&&this.tA&&this.tB&&(this.points.draw(this.tPoints,this.state,this.view,t,n,dt(e)),this.bloom.draw(this.tPoints,this.tA,this.tB),this.composite.draw(this.tPoints,this.tA,this.devW,this.devH,this.view.cssW,this.view.cssH,e,r))}},ut=class{canvas;g;kind=`canvas2d`;view=null;life=null;sprites=[];afterglow;dpr=1;constructor(e,t){this.canvas=e,this.g=t;let n=[[0,f.newborn],[3,f.young],[20,f.mature],[150,f.mature],[300,f.elder]];for(let e=0;e<16;e++){let t=e===15?300:(e/15)**2*300;this.sprites.push(this.sprite(en(n,t)))}this.afterglow=this.sprite(S(f.afterglow))}sprite(e){let t=document.createElement(`canvas`);t.width=t.height=32;let n=t.getContext(`2d`),r=n.createRadialGradient(16,16,0,16,16,16),i=t=>`rgba(${e[0]*255|0},${e[1]*255|0},${e[2]*255|0},${t})`;return r.addColorStop(0,i(1)),r.addColorStop(.25,i(.55)),r.addColorStop(1,i(0)),n.fillStyle=r,n.fillRect(0,0,32,32),t}setQuality(){}resize(){this.dpr=this.canvas.width/Math.max(1,this.canvas.clientWidth||this.canvas.width)}setGrid(e){this.view=e}upload(e,t=null){this.life=e,this.marks=t}marks=null;draw(e,t,n,r){let a=this.g,o=this.view,s=this.life,c=this.canvas.width,l=this.canvas.height,u=a.createLinearGradient(0,0,0,l);if(u.addColorStop(0,f.seaSurface),u.addColorStop(1,f.seaDeep),a.globalCompositeOperation=`source-over`,a.globalAlpha=1,a.fillStyle=u,a.fillRect(0,0,c,l),!o||!s||s.w!==o.cols)return;a.globalCompositeOperation=`lighter`;let p=this.dpr,m=o.cell*d.spriteRadius*2*p;for(let r=0;r<o.rows;r++)for(let i=0;i<o.cols;i++){let c=r*o.cols+i,[l,u]=tn(i,r),f=(o.offsetX+(i+.5+l)*o.cell)*p,h=(o.offsetY+(r+.5+u)*o.cell)*p;if(s.cells[c]){let n=s.age[c],r=this.marks&&this.marks[c]?dt(e):0;a.globalAlpha=Math.min(1,d.fallbackAlpha*(n===0?Math.min(1,t/d.birthSeconds):1)*(1+r));let i=this.sprites[Math.min(15,Math.round(Math.sqrt(Math.min(n,300)/300)*15))];a.drawImage(i,f-m/2,h-m/2,m,m)}else{let e=s.dead[c];if(e>250)continue;let r=((e-1)*n+t)/d.deathSeconds;if(r>=1)continue;a.globalAlpha=(1-r)*(1-r)*.6,a.drawImage(this.afterglow,f-m/2,h-m/2,m,m)}}a.lineWidth=1.5*p;for(let t of r.ripples){let n=(e-t.t0)/i.rippleSeconds;n<0||n>1||(a.globalAlpha=(1-n)*(1-n)*.5,a.strokeStyle=f.young,a.beginPath(),a.arc(t.x*p,t.y*p,n*i.rippleSeconds*i.rippleSpeed*p,0,Math.PI*2),a.stroke())}a.globalAlpha=1,a.globalCompositeOperation=`source-over`}};function dt(e){return .5-.5*Math.cos(e/a.pulseSeconds*Math.PI*2)}function en(e,t){for(let n=1;n<e.length;n++){let[r,i]=e[n],[a,o]=e[n-1];if(t<=r){let e=r===a?1:(t-a)/(r-a),n=S(o),s=S(i);return[n[0]+(s[0]-n[0])*e,n[1]+(s[1]-n[1])*e,n[2]+(s[2]-n[2])*e]}}return S(e[e.length-1][1])}function tn(e,t){let n=e=>e-Math.floor(e),r=n(Math.sin(e*127.1+t*311.7)*43758.5453),i=n(Math.sin(e*269.5+t*183.3)*43758.5453);return[(r-.5)*2*d.jitter,(i-.5)*2*d.jitter]}var t=class{ripples=[];wake=[];streaks=[];distort=!0;lastWake=null;ripple(e,t,n){this.ripples.push({x:e,y:t,t0:n}),this.ripples.length>i.maxRipples&&this.ripples.shift()}wakeTo(e,t,n){let r=this.lastWake,a=0,o=0;if(r){a=e-r.x,o=t-r.y;let n=Math.hypot(a,o);if(n<i.wakeSpacing)return;a/=n,o/=n}let s={x:e,y:t,dx:a,dy:o,t0:n};this.wake.push(s),this.lastWake=s,this.wake.length>i.wakePoints&&this.wake.shift()}endWake(){this.lastWake=null}prune(e){this.ripples=this.ripples.filter(t=>e-t.t0<i.rippleSeconds),this.wake=this.wake.filter(t=>e-t.t0<i.wakeSeconds)}},n=class{target;level=0;sum=0;frames=0;windowStart=-1;settle=0;constructor(e){this.target=e}get current(){return c.levels[this.level]}frame(e,t){if(this.windowStart<0)return this.windowStart=e,!1;if(this.settle>0)return this.settle-=t,this.windowStart=e,this.sum=0,this.frames=0,!1;if(this.sum+=t,this.frames++,e-this.windowStart<c.windowSeconds)return!1;let n=this.frames/Math.max(1e-6,this.sum);return this.windowStart=e,this.sum=0,this.frames=0,n<this.target*c.tolerance&&this.level<c.levels.length-1&&(this.level++,this.settle=c.settleSeconds,!0)}},w=[{id:1,name:`Block`,note:`いちばん小さな静物。四つの光が寄り添って動かない。`,ja:`石`,period:1,cells:h([`OO`,`OO`])},{id:2,name:`Blinker`,note:`縦と横を、ひと呼吸ごとに入れ替える。`,ja:`またたき`,period:2,cells:h([`OOO`])},{id:3,name:`Glider`,note:`4世代で形を戻しながら、斜めに泳いでいく。`,ja:`およぎ`,period:4,cells:h([`.O.`,`..O`,`OOO`])},{id:4,name:`Beehive`,note:`六つの光が輪になって、静かに留まる。`,ja:`巣`,period:1,cells:h([`.OO.`,`O..O`,`.OO.`])},{id:5,name:`Loaf`,note:`巣の片側が、少しふくらんだ形。`,ja:`かたパン`,period:1,cells:h([`.OO.`,`O..O`,`.O.O`,`..O.`])},{id:6,name:`Boat`,note:`角をひとつ欠いた、小さな舟。`,ja:`小舟`,period:1,cells:h([`OO.`,`O.O`,`.O.`])},{id:7,name:`Pond`,note:`八つの光が囲む、まるい水たまり。`,ja:`池`,period:1,cells:h([`.OO.`,`O..O`,`O..O`,`.OO.`])},{id:8,name:`Ship`,note:`小舟より少し長い、動かない船。`,ja:`船`,period:1,cells:h([`OO.`,`O.O`,`.OO`])},{id:9,name:`Toad`,note:`二列の光が、跳ねるように揺れる。`,ja:`かえる`,period:2,cells:h([`.OOO`,`OOO.`])},{id:10,name:`Beacon`,note:`二つの石が、角でまたたき合う。`,ja:`灯台`,period:2,cells:h([`OO..`,`OO..`,`..OO`,`..OO`])},{id:11,name:`LWSS`,note:`横へまっすぐ渡っていく、小さな群れ。`,ja:`渡り`,period:4,cells:h([`.O..O`,`O....`,`O...O`,`OOOO.`])},{id:12,name:`Pulsar`,note:`3世代ごとに大きく脈打つ。四方どこから見ても同じ形。`,ja:`脈`,period:3,cells:h([`..OOO...OOO..`,`.............`,`O....O.O....O`,`O....O.O....O`,`O....O.O....O`,`..OOO...OOO..`,`.............`,`..OOO...OOO..`,`O....O.O....O`,`O....O.O....O`,`O....O.O....O`,`.............`,`..OOO...OOO..`])}],rn=e=>{let t=_(e).map(([e,t])=>t*256+e);return t.sort((e,t)=>e-t),t.join(`,`)},an=null,on=()=>an??=function(){let e=new Map;for(let t of w){let n=new p(40,40);b(n,t.cells,20,20,0,0);for(let r=0;r<t.period;r++){let r=[];for(let e=0;e<n.h;e++)for(let t=0;t<n.w;t++)n.get(t,e)&&r.push([t,e]);for(let n=0;n<8;n++)e.set(rn(g(r,n)),t.id);n.step()}}return e}();function sn(e){let{w:t,h:n,cells:r}=e,i=on(),o=new Uint8Array(t*n),s=[],c=[],l=[],u=a.clusterReach;for(let e=0;e<r.length;e++){if(!r[e]||o[e])continue;o[e]=1;let d=[],f=!1;for(c.length=0,l.length=0,c.push(e%t),l.push(Math.floor(e/t));c.length;){let e=c.pop(),i=l.pop();f||d.push([e,i]),d.length>=a.maxClusterCells&&(f=!0);for(let a=-u;a<=u;a++)for(let s=-u;s<=u;s++){if(!s&&!a)continue;let u=e+s,d=i+a,f=(d%n+n)%n*t+(u%t+t)%t;r[f]&&!o[f]&&(o[f]=1,c.push(u),l.push(d))}}if(f)continue;let p=i.get(rn(d));if(p===void 0)continue;let m=1/0,h=1/0,g=-1/0,_=-1/0;for(let[e,t]of d)e<m&&(m=e),t<h&&(h=t),e>g&&(g=e),t>_&&(_=t);let v=Math.floor(m/t)*t,y=Math.floor(h/n)*n;s.push({id:p,cells:d.map(([e,t])=>[e-v,t-y]),minX:m-v,minY:h-y,maxX:g-v,maxY:_-y})}return s}var T=w.length,r=class{seconds=0;nextAt=new Map;update(e,t,n){this.seconds+=e;let r=a.guarantee,i=this.seconds,o=t.size,s=[],c=(e,n)=>{if(t.has(e)||!n){this.nextAt.delete(e);return}let a=this.nextAt.get(e);(a===void 0||i>=a)&&(s.push(e),this.nextAt.set(e,i+r.repeatSeconds))};return c(10,i>=r.beaconAfterSeconds&&!n.has(10)||this.nextAt.has(10)),c(11,i>=r.lwssAfterSeconds||o>=r.lwssAfterCollected),c(12,i>=r.pulsarAfterSeconds||o>=r.pulsarAfterCollected),s}};function cn(e){let t=a.guarantee;return e===12?t.clearPulsar:e===11?t.clearLwss:t.clearBeacon}function ln(e){return w.find(t=>t.id===e)?.cells??h([`OO`,`OO`])}function un(e,t,n){if(!Number.isInteger(t)||!Number.isInteger(n)||t<8||n<8||t*n>1e6)return null;let r;try{r=atob(e)}catch{return null}if(r.length!==Math.ceil(t*n/8))return null;let i=new p(t,n);for(let e=0;e<t*n;e++)r.charCodeAt(e>>3)>>(e&7)&1&&(i.cells[e]=1,i.age[e]=l.restoredAge,i.dead[e]=0);return i}function dn(e){if(!e)return null;try{let t=JSON.parse(e);if(!t||typeof t!=`object`||t.v!==l.version)return null;let n=Array.isArray(t.dex)?t.dex.filter(e=>Number.isInteger(e)&&e>=1&&e<=T):[],r=t.settings&&typeof t.settings==`object`?t.settings:{},i=typeof r.reducedMotion==`boolean`?r.reducedMotion:null,a=null,o=t.board;return o&&typeof o==`object`&&typeof o.data==`string`&&typeof o.w==`number`&&typeof o.h==`number`&&(a=un(o.data,o.w,o.h)),{dex:[...new Set(n)],settings:{reducedMotion:i},board:a}}catch{return null}}var er=class{el;gone=!1;constructor(e){this.el=e}update(e){!this.gone&&e>=E.hintDelaySeconds&&this.el.classList.add(`show`)}dismiss(){this.gone||(this.gone=!0,this.el.classList.remove(`show`))}},tr=`http://www.w3.org/2000/svg`;function nr(e,t){let n=document.createElementNS(tr,`svg`);if(n.setAttribute(`aria-hidden`,`true`),!t){n.setAttribute(`viewBox`,`0 0 3 3`);for(let[e,t]of[[.8,1.5],[1.5,1.5],[2.2,1.5]]){let r=document.createElementNS(tr,`circle`);r.setAttribute(`cx`,String(e)),r.setAttribute(`cy`,String(t)),r.setAttribute(`r`,`0.16`),n.append(r)}return n}let{w:r,h:i}=v(e.cells),a=Math.max(r,i,3);n.setAttribute(`viewBox`,`${-(a-r)/2} ${-(a-i)/2} ${a} ${a}`);for(let[t,r]of e.cells){let e=document.createElementNS(tr,`circle`);e.setAttribute(`cx`,String(t+.5)),e.setAttribute(`cy`,String(r+.5)),e.setAttribute(`r`,`0.36`),n.append(e)}return n}var rr=class{known;el;items=new Map;card;open=null;onOpen=null;finaleButton;constructor(e,t){this.known=t,this.el=document.createElement(`nav`),this.el.className=`dex`,this.el.setAttribute(`aria-label`,`図鑑`);let n=document.createElement(`ol`);for(let e of w){let t=document.createElement(`li`),r=document.createElement(`button`);r.type=`button`,r.addEventListener(`click`,()=>this.toggle(e.id)),t.append(r),n.append(t),this.items.set(e.id,r)}this.card=document.createElement(`div`),this.card.className=`card`,this.card.hidden=!0,this.card.setAttribute(`role`,`dialog`),this.finaleButton=document.createElement(`button`),this.finaleButton.type=`button`,this.finaleButton.className=`offshore`,this.finaleButton.textContent=`沖へ`,this.finaleButton.hidden=!0,this.el.append(this.card,n,this.finaleButton),e.append(this.el),this.refresh(),addEventListener(`keydown`,e=>{e.key===`Escape`&&this.close()}),addEventListener(`pointerdown`,e=>{this.open!==null&&!this.el.contains(e.target)&&this.close()})}refresh(){for(let e of w){let t=this.items.get(e.id),n=this.known.has(e.id);t.replaceChildren(nr(e,n)),t.classList.toggle(`known`,n),t.setAttribute(`aria-label`,n?`${e.ja}（${e.name}）`:`${e.id}番 未発見`),t.setAttribute(`aria-disabled`,String(!n))}}slotCenter(e){let t=this.items.get(e).getBoundingClientRect();return[t.left+t.width/2,t.top+t.height/2]}toggle(e){if(!this.known.has(e))return;if(this.open===e){this.close();return}let t=w.find(t=>t.id===e);this.card.replaceChildren();let n=document.createElement(`p`);n.className=`name`,n.textContent=t.ja;let r=document.createElement(`span`);r.textContent=t.name,n.append(r);let i=document.createElement(`p`);i.className=`meta`,i.textContent=t.period===1?`周期 1（動かない）`:`周期 ${t.period}`;let a=document.createElement(`p`);a.textContent=t.note,this.card.append(n,i,a),this.card.setAttribute(`aria-label`,t.ja),this.card.hidden=!1;for(let[t,n]of this.items)n.setAttribute(`aria-expanded`,String(t===e));this.open=e,this.onOpen?.()}close(){this.card.hidden=!0,this.open=null;for(let e of this.items.values())e.removeAttribute(`aria-expanded`)}};function ir(e,t,n,r,i=!1){let o=document.createElement(`p`);o.className=i?`label small`:`label`,o.textContent=`${t.ja}`;let s=document.createElement(`span`);return s.textContent=t.name,o.append(s),o.style.left=`${n}px`,o.style.top=`${r}px`,e.append(o),i||o.animate([{opacity:0},{opacity:1,offset:.12},{opacity:1,offset:.8},{opacity:0}],{duration:a.nameSeconds*1e3,fill:`forwards`}).finished.then(()=>o.remove(),()=>o.remove()),o}var ar=class{sea;rng;reduced;onChoice;overlay;g;panel;outer;t=0;genAcc=0;done=!1;raf=0;last=0;cx=0;cy=0;constructor(e,t,n,r){this.sea=e,this.rng=t,this.reduced=n,this.onChoice=r,document.body.classList.add(`finale`),this.overlay=document.createElement(`canvas`),this.overlay.className=`finale-sky`,this.overlay.setAttribute(`aria-hidden`,`true`),this.g=this.overlay.getContext(`2d`),document.body.append(this.overlay),this.panel=document.createElement(`div`),this.panel.className=`finale-panel`,this.panel.innerHTML=`<p class="line" role="status"></p><div class="choices" hidden><button type="button" data-c="back">戻る</button><button type="button" data-c="new">新しい海</button></div>`,document.body.append(this.panel),this.panel.querySelectorAll(`button`).forEach(e=>e.addEventListener(`click`,t=>{t.stopPropagation(),this.close(e.dataset.c)})),this.outer=function(e){let t=o,n=new p(t.outerCols,t.outerRows),r=Math.floor(n.w/2),i=Math.floor(n.h/2),a=w.filter(e=>t.otherKinds.includes(e.id));for(let o=t.lattice/2;o<n.h-t.lattice/2;o+=t.lattice)for(let s=t.lattice/2;s<n.w-t.lattice/2;s+=t.lattice){if(Math.abs(s-r)<t.lattice+t.latticeJitter&&Math.abs(o-i)<t.lattice+t.latticeJitter||e.next()>t.fill)continue;let c=t.latticeJitter,l=Math.round(s)+e.int(2*c+1)-c,u=Math.round(o)+e.int(2*c+1)-c;b(n,a[e.int(a.length)].cells,l,u,e.int(8),0)}for(let e of[-1,0,1])n.set(r+e,i,!0);return n}(t),this.cx=Math.floor(this.outer.w/2),this.cy=Math.floor(this.outer.h/2),this.onKey=this.onKey.bind(this),this.onTap=this.onTap.bind(this),addEventListener(`keydown`,this.onKey),this.overlay.addEventListener(`pointerdown`,this.onTap),this.resize(),this.last=performance.now(),this.raf=requestAnimationFrame(e=>this.frame(e))}onKey(e){e.key===`Escape`&&this.skip()}onTap(){this.skip()}resize(){let e=Math.min(2,devicePixelRatio||1);this.overlay.width=Math.round(innerWidth*e),this.overlay.height=Math.round(innerHeight*e),this.g.setTransform(e,0,0,e,0,0)}skip(){this.t<o.choiceAt&&(this.t=o.choiceAt)}frame(e){if(this.done)return;let t=Math.min(.1,(e-this.last)/1e3);this.last=e,this.t+=t;let n=o,r=this.t,i=innerWidth,a=innerHeight;this.overlay.width!==Math.round(i*Math.min(2,devicePixelRatio||1))&&this.resize();let s=Math.min(1,Math.max(0,(r-n.pullStart)/(n.pullEnd-n.pullStart))),c=s*s*(3-2*s),l=n.pitchPx,u=Math.exp(Math.log(Math.max(i,a))*(1-c)+Math.log(l)*c),d=u/Math.max(i,a);if(this.reduced){let e=Math.min(1,r/n.pullEnd);this.sea.style.opacity=String(Math.max(0,1-e*2)),this.sea.style.transform=``,this.overlay.style.opacity=String(Math.max(0,e*2-1))}else this.sea.style.transformOrigin=`50% 50%`,this.sea.style.transform=`scale(${d})`,this.sea.style.opacity=String(Math.max(0,Math.min(1,(d-.004)/.03))),this.overlay.style.opacity=String(Math.min(1,s*2.5));r>=n.lifeStart&&(this.genAcc+=t,this.genAcc>=n.genSeconds&&(this.genAcc-=n.genSeconds,this.outer.step()));let f=this.reduced?l:u;this.draw(i,a,f,r);let p=this.panel.querySelector(`.line`);r>=n.lineAt&&!p.textContent&&(p.textContent=`この海も、ひとつの光だった。`),this.panel.classList.toggle(`show`,r>=n.lineAt);let m=this.panel.querySelector(`.choices`);r>=n.choiceAt&&m.hidden&&(m.hidden=!1,m.querySelector(`button`).focus()),this.raf=requestAnimationFrame(e=>this.frame(e))}draw(e,t,n,r){let i=this.g;i.clearRect(0,0,e,t),i.globalCompositeOperation=`lighter`;let a=this.outer,s=e/2,c=t/2,l=Math.max(1.2,n*.32),u=Math.ceil(Math.max(e,t)/n/2)+1;for(let e=-u;e<=u;e++)for(let t=-u;t<=u;t++){let r=this.cx+t,i=this.cy+e;if(r<0||i<0||r>=a.w||i>=a.h||t===0&&e===0)continue;let u=i*a.w+r,d=a.cells[u],p=a.dead[u];if(!d&&p>6)continue;let m=d?.75:(1-p/7)*.35,h=a.age[u],g=d?h>40?f.elder:h>6?f.mature:f.young:f.afterglow,_=(or(r,i)-.5)*2*o.lightJitter,v=(or(i+.5,r)-.5)*2*o.lightJitter;this.dot(s+(t+_)*n,c+(e+v)*n,l,g,m)}let d=.85+.15*Math.sin(r*2.1);this.dot(s,c,l*1.15,f.newborn,Math.min(1,.4+r/4)*d),i.globalCompositeOperation=`source-over`}sprites=new Map;sprite(e){let t=this.sprites.get(e);if(!t){t=document.createElement(`canvas`),t.width=t.height=32;let n=t.getContext(`2d`),r=n.createRadialGradient(16,16,0,16,16,16);r.addColorStop(0,e),r.addColorStop(.3,e+`99`),r.addColorStop(1,e+`00`),n.fillStyle=r,n.fillRect(0,0,32,32),this.sprites.set(e,t)}return t}dot(e,t,n,r,i){let a=this.g,o=n*2.2;a.globalAlpha=i,a.drawImage(this.sprite(r),e-o,t-o,o*2,o*2),a.globalAlpha=1}close(e){this.done=!0,cancelAnimationFrame(this.raf),removeEventListener(`keydown`,this.onKey),this.overlay.remove(),this.panel.remove(),this.sea.style.transform=``,this.sea.style.opacity=``,document.body.classList.remove(`finale`),this.onChoice(e)}oursAlive(){return this.outer.get(this.cx,this.cy)===1}};function or(e,t){let n=Math.sin(e*127.1+t*311.7)*43758.5453;return n-Math.floor(n)}var sr=class{ctx=null;master=null;drone=null;on=!1;toggle(){return this.on?this.off():this.start(),this.on}start(){let e=window.AudioContext??window.webkitAudioContext;if(!e)return;this.ctx??=new e,this.ctx.resume();let t=this.ctx;this.master=t.createGain(),this.master.gain.value=0,this.master.gain.linearRampToValueAtTime(s.master,t.currentTime+1.5),this.master.connect(t.destination);let n=t.createBiquadFilter();n.type=`lowpass`,n.frequency.value=s.droneCutoff,n.Q.value=.4;let r=t.createGain();r.gain.value=s.droneGain,n.connect(r).connect(this.master);let i=s.droneHz.map((e,r)=>{let i=t.createOscillator();return i.type=r===0?`sine`:`triangle`,i.frequency.value=e,i.detune.value=r*4,i.connect(n),i.start(),i}),a=t.createOscillator(),o=t.createGain();a.frequency.value=s.droneBreathHz,o.gain.value=s.droneGain*.35,a.connect(o).connect(r.gain),a.start(),this.drone={stop:()=>{for(let e of[...i,a])e.stop()}},this.on=!0}off(){if(!this.ctx||!this.master){this.on=!1;return}let e=this.ctx,t=this.master,n=this.drone;t.gain.cancelScheduledValues(e.currentTime),t.gain.setValueAtTime(t.gain.value,e.currentTime),t.gain.linearRampToValueAtTime(0,e.currentTime+.6),setTimeout(()=>{n?.stop(),t.disconnect()},700),this.master=null,this.drone=null,this.on=!1}collect(e){if(!this.on||!this.ctx||!this.master)return;let t=this.ctx,n=t.currentTime,r=function(e){let t=[0,2,4,7,9],n=Math.max(0,e-1),r=t[n%5]+12*Math.floor(n/5);return s.baseHz*2**(r/12)}(e),i=t.createOscillator(),a=t.createGain();i.type=`sine`,i.frequency.value=r;let o=t.createOscillator();o.type=`sine`,o.frequency.value=r*2;let c=t.createGain();c.gain.value=.18,a.gain.setValueAtTime(0,n),a.gain.linearRampToValueAtTime(s.noteGain,n+.02),a.gain.exponentialRampToValueAtTime(1e-4,n+s.noteSeconds),i.connect(a),o.connect(c).connect(a),a.connect(this.master),i.start(n),o.start(n),i.stop(n+s.noteSeconds),o.stop(n+s.noteSeconds)}get created(){return this.ctx!==null}},cr=class{h;el;panel;reduce;restartBtn;armed=!1;constructor(e,t){this.h=t,this.el=document.createElement(`div`),this.el.className=`controls`;let n=lr(`音`,`sound`);n.setAttribute(`aria-pressed`,`false`),n.addEventListener(`click`,()=>{let e=t.toggleSound();n.setAttribute(`aria-pressed`,String(e)),n.classList.toggle(`on`,e)});let r=lr(`設定`,`gear`);r.setAttribute(`aria-expanded`,`false`),r.setAttribute(`aria-controls`,`settings-panel`),this.panel=document.createElement(`div`),this.panel.className=`panel`,this.panel.id=`settings-panel`,this.panel.hidden=!0;let i=document.createElement(`label`);this.reduce=document.createElement(`input`),this.reduce.type=`checkbox`,this.reduce.addEventListener(`change`,()=>t.setReduced(this.reduce.checked)),i.append(this.reduce,document.createTextNode(`動きを控えめにする`)),this.restartBtn=lr(`最初から`,`restart`),this.restartBtn.addEventListener(`click`,()=>{this.armed?(this.disarm(),this.close(r),t.restart()):(this.armed=!0,this.restartBtn.textContent=`もう一度押すと、図鑑も消えます`)}),this.panel.append(i,this.restartBtn),r.addEventListener(`click`,()=>this.panel.hidden?this.open(r):this.close(r)),addEventListener(`keydown`,e=>{e.key===`Escape`&&!this.panel.hidden&&(this.close(r),r.focus())}),addEventListener(`pointerdown`,e=>{!this.panel.hidden&&!this.el.contains(e.target)&&this.close(r)}),this.el.append(n,r,this.panel),e.append(this.el)}open(e){this.reduce.checked=this.h.isReduced(),this.panel.hidden=!1,e.setAttribute(`aria-expanded`,`true`)}close(e){this.panel.hidden=!0,e.setAttribute(`aria-expanded`,`false`),this.disarm()}disarm(){this.armed=!1,this.restartBtn.textContent=`最初から`}};function lr(e,t){let n=document.createElement(`button`);return n.type=`button`,n.className=t,n.textContent=e,n}var D=new URLSearchParams(location.search),ur=D.get(`debug`)===`1`,dr=D.get(`capture`)===`1`,ei=D.get(`seed`),ti=D.get(`dex`),ni=D.get(`finale`)===`1`,ri=ei!==null||ti!==null||ni,ii=function(e,t){return e!==null&&/^\d+$/.test(e)?Number(e)>>>0:t>>>0}(ei,Date.now()),O=function(e){let t=e>>>0,n=()=>{t=t+0x6d2b79f5>>>0;let e=t;return e=Math.imul(e^e>>>15,e|1),(((e^=e+Math.imul(e^e>>>7,e|61))^e>>>14)>>>0)/4294967296};return{next:n,int:e=>Math.floor(n()*e),state:()=>t}}(ii);dr&&document.body.classList.add(`capture`);var ai=(()=>{try{return localStorage}catch{return null}})(),k=ri?null:function(e){try{return dn(e?.getItem(l.key)??null)}catch{return null}}(ai),oi=k?.settings??{reducedMotion:null},A=new Set(k?.dex??[]);if(ti!==null){let e=Math.max(0,Math.min(T,Number.parseInt(ti,10)||0));for(let t=1;t<=e;t++)A.add(t)}var si=new Set(A),ci=matchMedia(`(prefers-reduced-motion: reduce)`),j=()=>oi.reducedMotion??ci.matches,li=()=>1/(j()?x.gensPerSecondReduced:x.gensPerSecond),M=function(e,t=!1){if(!t){let t=e.getContext(`webgl2`,{antialias:!1,alpha:!1,premultipliedAlpha:!1,powerPreference:`high-performance`});if(t)try{return new lt(e,t)}catch(e){console.warn(`yakou: WebGL2 failed, using Canvas 2D`,e)}}let n=e,r=n.getContext(`2d`);if(!(r||=(n=e.cloneNode(),e.replaceWith(n),n.getContext(`2d`))))throw Error(`no 2d context`);return new ut(n,r)}(document.getElementById(`sea`)),N=M.canvas,P=new t,ui=document.getElementById(`layer`),di=document.getElementById(`live`),F=innerWidth,I=innerHeight,{cols:L,rows:R,cell:z}=m(F,I),B;k?.board?B=k.board.w===L&&k.board.h===R?k.board:p.resizedFrom(k.board,L,R):(B=new p(L,R),re(B,O));var ea=new e(O),ta=new r,V=new Uint8Array(L*R),na=[];function H(){return{cols:L,rows:R,cell:z,offsetX:(F-L*z)/2,offsetY:(I-R*z)/2,cssW:F,cssH:I}}var ra=(e,t)=>{let n=H();return[Math.floor((e-n.offsetX)/z),Math.floor((t-n.offsetY)/z)]},ia=(e,t)=>{let n=H();return[n.offsetX+(e+.5)*z,n.offsetY+(t+.5)*z]},aa=e=>{let t=H();return{x0:t.offsetX+e.minX*z,y0:t.offsetY+e.minY*z,x1:t.offsetX+(e.maxX+1)*z,y1:t.offsetY+(e.maxY+1)*z}},U=new n(matchMedia(`(pointer: coarse)`).matches?c.targetTouch:c.targetDesktop);function oa(){let e=Math.min(d.maxPixelRatio,devicePixelRatio||1)*U.current.resolution;N.width=Math.round(F*e),N.height=Math.round(I*e),M.resize(N.width,N.height)}function W(){na=sn(B),V=new Uint8Array(B.w*B.h);for(let e of na)if(si.add(e.id),!A.has(e.id))for(let t=e.minY-2;t<=e.maxY+2;t++)for(let n=e.minX-2;n<=e.maxX+2;n++)V[B.index(n,t)]=255}oa(),M.setGrid(H()),W(),M.upload(B,V);var sa=F,ca=I;function G(){ri||function(e,t){try{return e?.setItem(l.key,t),!0}catch{return!1}}(ai,function(e,t,n){return JSON.stringify({v:l.version,dex:[...e].sort((e,t)=>e-t),settings:t,board:{w:n.w,h:n.h,data:function(e){let t=e.w*e.h,n=new Uint8Array(Math.ceil(t/8));for(let r=0;r<t;r++)e.cells[r]&&(n[r>>3]|=1<<(r&7));let r=``;for(let e=0;e<n.length;e++)r+=String.fromCharCode(n[e]);return btoa(r)}(n)}})}(A,oi,B))}addEventListener(`resize`,()=>{F=innerWidth,I=innerHeight,oa();let e=Math.abs(F-sa)>1,t=Math.abs(I-ca)/Math.max(1,ca)>u.ignoreHeightFraction;(e||t)&&(sa=F,ca=I,{cols:L,rows:R,cell:z}=m(F,I),L!==B.w||R!==B.h)&&(B=p.resizedFrom(B,L,R),W()),M.setGrid(H()),M.upload(B,V)}),setInterval(()=>{document.visibilityState===`visible`&&G()},l.everySeconds*1e3);var la=document.getElementById(`ui`),K=new rr(la,A),ua=new sr;new cr(la,{isReduced:j,setReduced:e=>{oi.reducedMotion=e===ci.matches?null:e,G()},toggleSound:()=>ua.toggle(),restart:()=>{A.clear(),si.clear(),K.refresh(),B=new p(L,R),re(B,O),W(),M.upload(B,V),da(),G(),di.textContent=`新しい海になった。図鑑も空になった。`}});function da(){K.finaleButton.hidden=A.size<T}var q=null;function eo(){q||=(K.close(),new ar(N,O,j(),e=>{q=null,e===`new`&&(B=new p(L,R),re(B,O),W(),M.upload(B,V),G()),oo(),K.finaleButton.focus()}))}K.finaleButton.addEventListener(`click`,eo),da(),ni&&eo();function to(e,t,n,r){let i=n?a.hitTouch:a.hitMouse,o=null,s=1/0;for(let n of sn(B)){if(A.has(n.id)!==r)continue;let a=aa(n),c=Math.max(a.x0-e,0,e-a.x1),l=Math.max(a.y0-t,0,t-a.y1),u=Math.hypot(c,l);u<=i&&u<s&&(o=n,s=u)}return o}var no=[],J=[],ro=new er(document.getElementById(`hint`)),io=performance.now(),Y=null,X=null,ao=0;function oo(){io=performance.now(),document.body.classList.remove(`idle`)}N.addEventListener(`pointerdown`,e=>{if(oo(),ro.dismiss(),!Y){try{N.setPointerCapture(e.pointerId)}catch{}Y={id:e.pointerId,x:e.clientX,y:e.clientY,t:performance.now(),drag:!1,touch:e.pointerType!==`mouse`},P.ripple(e.clientX,e.clientY,Q)}}),N.addEventListener(`pointermove`,e=>{oo(),Y?e.pointerId===Y.id&&(!Y.drag&&Math.hypot(e.clientX-Y.x,e.clientY-Y.y)>E.tapSlop&&(Y.drag=!0,P.wakeTo(Y.x,Y.y,Q)),Y.drag&&P.wakeTo(e.clientX,e.clientY,Q)):function(e){if(e.pointerType!==`mouse`)return;let t=performance.now();if(t-ao<120)return;ao=t;let n=to(e.clientX,e.clientY,!1,!0);if(X?.remove(),X=null,n){let e=aa(n);X=ir(ui,w.find(e=>e.id===n.id),(e.x0+e.x1)/2,e.y0-8,!0)}}(e)});var so=(e,t)=>{if(!Y||e.pointerId!==Y.id)return;let n=performance.now();!t&&!Y.drag&&n-Y.t<=E.tapMs&&function(e,t,n,r){let i=to(e,t,n,!1);if(i){{let e=i,t=w.find(t=>t.id===e.id);A.add(e.id);let n=aa(e);ir(ui,t,(n.x0+n.x1)/2,n.y0-10),function(e,t,n,r){let i=[];return t.forEach(([t,o],s)=>{let c=document.createElement(`i`);c.className=`mote`,c.style.left=`${t}px`,c.style.top=`${o}px`,e.append(c);let l=n[0]-t,u=n[1]-o,d=r?[{opacity:1},{opacity:0}]:[{transform:`translate(-50%,-50%) scale(1)`,opacity:1},{transform:`translate(calc(-50% + ${(Math.random()-.5)*18}px), calc(-50% - 26px)) scale(1.2)`,opacity:1,offset:.3},{transform:`translate(calc(-50% + ${l}px), calc(-50% + ${u}px)) scale(0.4)`,opacity:.2}],f=c.animate(d,{duration:a.flyMs+s*25,easing:`cubic-bezier(.4,0,.2,1)`,fill:`forwards`});i.push(f.finished.then(()=>c.remove(),()=>c.remove()))}),Promise.all(i).then(()=>void 0)}(ui,e.cells.map(([e,t])=>ia(e,t)),K.slotCenter(e.id),j()).then(()=>K.refresh()),di.textContent=`${t.ja}（${t.name}）を見つけた。${T}種のうち${A.size}種め。`,ua.collect(e.id),W(),M.upload(B,V),G(),da()}return}if(!function(e){for(;J.length&&e-J[0]>1e3;)J.shift();return J.length>=E.maxPlantsPerSecond?!1:(J.push(e),!0)}(r))return;let[o,s]=ra(e,t);no.push({x:o,y:s})}(Y.x,Y.y,Y.touch,n),P.endWake(),Y=null};N.addEventListener(`pointerup`,e=>so(e,!1)),N.addEventListener(`pointercancel`,e=>so(e,!0)),N.addEventListener(`pointerleave`,()=>{X?.remove(),X=null}),addEventListener(`keydown`,oo);var Z=0,co=performance.now(),Q=0,$=document.visibilityState===`visible`,lo=0,uo=co,es=0,ts=-1,ns=ur?document.createElement(`pre`):null;function rs(e){B.step(),ea.update(e,B);for(let t of ta.update(e,A,si))ea.launch({cells:ln(t),x:O.int(B.w),y:O.int(B.h),o:O.int(8),clearRadius:cn(t)});for(let e of no.splice(0)){let t=te[O.int(te.length)];b(B,y[t],e.x,e.y,O.int(8),C.clearRadius)}B.generation%a.scanEveryGens===0&&W()}function is(e){if(!$)return;let t=Math.min(.25,(e-co)/1e3);co=e,Q+=t,Z+=t;let n=li(),r=0;for(;Z>=n&&r<x.maxGensPerFrame;)rs(n),Z-=n,r++;if(Z>=n&&(Z%=n),r>0&&M.upload(B,V),P.distort=!j(),P.prune(Q),P.streaks=ea.runs.map(e=>{let[t,n]=ia(e.fromX,e.fromY),[r,i]=ia(e.cargo.x,e.cargo.y);return{x0:t,y0:n,x1:r,y1:i,p:e.t/nn.streakSeconds}}),M.draw(Q,Z,n,P),ts<0&&(ts=e),!q&&U.frame(Q,t)){let e=U.current;M.setQuality(e.particles,e.blur),oa()}if(ro.update(Q),e-io>E.idleSeconds*1e3&&document.body.classList.add(`idle`),lo++,e-uo>=500&&(es=lo*1e3/(e-uo),lo=0,uo=e,ns)){let e=B.population();ns.textContent=`${M.kind}  ${es.toFixed(0)} fps
seed ${ii}  grid ${B.w}×${B.h}
gen ${B.generation}  alive ${e} (${(e/(B.w*B.h)*100).toFixed(1)}%)  births ${B.births}
tide in ${(ie(B.w*B.h)-ea.elapsed).toFixed(1)} s  t ${ta.seconds.toFixed(0)} s
found ${na.map(e=>w[e.id-1].name).join(` `)||`-`}
dex ${A.size}/${T}  seen ${[...si].sort((e,t)=>e-t).join(`,`)}  quality ${U.level}`}requestAnimationFrame(is)}ns&&(ns.className=`debug`,document.body.append(ns)),document.addEventListener(`visibilitychange`,()=>{let e=document.visibilityState===`visible`;e&&!$?($=!0,co=performance.now(),requestAnimationFrame(is)):e||($=!1,G())}),addEventListener(`pagehide`,G),ur&&(window.__yakou={targets:()=>sn(B).filter(e=>!A.has(e.id)).map(e=>({id:e.id,...aa(e)})),collected:()=>[...A].sort((e,t)=>e-t),population:()=>B.population(),fps:()=>es,gensPerSecond:()=>1/li(),quality:()=>U.level,audio:()=>({created:ua.created,on:ua.on}),firstFrameAt:()=>ts,finale:()=>q?{line:document.querySelector(`.finale-panel .line`)?.textContent??``,choices:!document.querySelector(`.finale-panel .choices`).hidden,oursAlive:q.oursAlive()}:null}),$&&requestAnimationFrame(is);