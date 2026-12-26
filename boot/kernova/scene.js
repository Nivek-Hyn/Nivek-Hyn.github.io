/**
 * KERNOVA's loading and title picture (index.html, Game/Kingdom/KernovaTitle.js): the archipelago at night, its kernel on
 * top of the main island. While the game loads the lights come on from the far islands to the city; once it is ready the
 * kernel starts and its light runs out over everything. Every neon takes its colour from one long gradient that slides
 * across the picture: no hue is painted in.
 *
 * Four grey plates per framing (`wide/`, and `tall/` for an upright screen) (rendered in Blender):
 * `white` the light without a hue, `neon` the light that has one (both logarithmic, up to 60), `hue` where that light
 * sits in the gradient (over 0.93: a warm window, which keeps its colour), `depth` how far things are. What moves is drawn
 * here, in the same space, behind and in front of the city by that depth: the kernel's rings, the traffic, the beam.
 *
 * Runs in a worker with a canvas of its own, so that it keeps moving while the page is busy building the world; the page
 * runs it itself where a browser cannot do that. No dependency.
 */
(function()
{
    const SETS = {
        wide: { folder: 'wide/', box: [ 0, 0, 1920, 1080 ], bot: [ 284, 1000, 620, 1 ], eye: [ 422, 715, 27 ], span: [ 0.55, 0.12, 0 ] },
        tall: { folder: 'tall/', box: [ 560, - 300, 800, 1740 ], bot: [ 575, 1235, 905, 0.5 ], eye: [ 661, 949, 14 ], span: [ 0.75, 0.3, - 0.1 ] },
    }
    // Under this width for a height, the wide view would cut the islands (KernovaTitle.css has the same limit)
    const UPRIGHT = 0.8
    const START = 3400
    // One turn of the gradient, in seconds (KernovaTitle.js colours the menu with the same clock)
    const TURN = 48

    // The camera the plates were rendered with, in the scene's metres
    const CAMERA = { z: 3.1, pitch: 0.08018484730131624, f: 1866.6666666667 }
    const KERNEL = [ 0, 442, 108.6 ]

    const COMMON = `#version 300 es
precision highp float;
const vec3 W0 = vec3(.0060, 1., .3515), W1 = vec3(.0052, .5776, 1.), W2 = vec3(.0284, .1095, 1.), W3 = vec3(.1946, .0252, 1.), W4 = vec3(1., .0070, .4793), W5 = vec3(1., .2307, .0052), W6 = vec3(.5776, 1., .0130);
vec3 wheel(float s){
    s = fract(s)*7.; float k = fract(s);
    if(s < 1.) return mix(W0, W1, k); if(s < 2.) return mix(W1, W2, k); if(s < 3.) return mix(W2, W3, k); if(s < 4.) return mix(W3, W4, k);
    if(s < 5.) return mix(W4, W5, k); if(s < 6.) return mix(W5, W6, k); return mix(W6, W0, k);
}
float h(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
uniform vec4 box; uniform vec3 view, span; uniform vec2 res; uniform float t, turn, load, sun;
uniform sampler2D Z;
const vec2 K = vec2(960., 252.);
// how far a point of the picture is, in metres
float far(vec2 p){ float d = texture(Z, (p - box.xy)/box.zw).r; return d > .985 ? 1e5 : d < .02 ? 10. : d < .2 ? (d - .02)/.18*300. : 300.*exp2((d - .2)/.77*2.6); }
// how lit a point is: the lights come on toward the city while the game loads, then the kernel's wave takes them to full
float lit(vec2 p, float d, float seed){
    float turnOn = .82*exp(-d/430.) + .16*seed, low = mix(.035, .30, smoothstep(turnOn - .05, turnOn + .05, load*1.06));
    float R = sun*sun*(2.2 - 1.2*sun)*1900., near = smoothstep(R + 1., R - 240., d)*step(.001, sun);
    return mix(low, 1., near) + 1.5*exp(-pow((d - R)/80., 2.))*step(.001, sun)*(1. - sun);
}
// the kernel beats: now and then a faint ring of light leaves it
float beat(float d){ float a = fract(t/9.); return 1. + .75*exp(-pow((d - a*1500.)/70., 2.))*(1. - a)*step(1., sun); }
`
    const FULL = `#version 300 es
void main(){ vec2 v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(v*2. - 1., 0., 1.); }`

    const SCENE = COMMON + `
uniform sampler2D W, N, H, L; uniform vec4 bot, name; uniform vec3 eye; out vec4 o;
float grey(sampler2D s, vec2 p){ return texture(s, (p - box.xy)/box.zw).r; }
float open(float v){ return (exp2(v*13.5509) - 1.)/200.; }
void main(){
    vec2 g = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y), p = (g - res*.5)/view.z + view.xy;
    // the robot breathes
    p.y += 1.5*bot.w*sin(t*1.7)*smoothstep(bot.x, bot.x + 26.*bot.w, p.x)*smoothstep(bot.x + 178.*bot.w, bot.x + 156.*bot.w, p.x)*smoothstep(bot.y, bot.y - 200.*bot.w, p.y)*smoothstep(bot.z, bot.z + 20.*bot.w, p.y);
    float z = far(p), front = step(z, 40.), d = distance(p, K), hue = grey(H, p);
    float white = open(grey(W, p)), neon = open(grey(N, p)), warm = smoothstep(.90, .95, hue);
    vec3 tint = mix(wheel(span.x*p.x/1920. + span.y*p.y/1080. + span.z + .30*min(hue/.85, 1.) - turn), vec3(1., .323, .107), warm);
    float cell = h(floor(p/vec2(9., 7.))), on = lit(p, d, cell), sky = step(9e4, z);
    // the haze is the light of the town: it comes with it
    on = mix(on, mix(.10 + .16*load, 1., smoothstep(0., 1., sun)), sky);
    on = mix(on, mix(.34, 1., smoothstep(.1, .7, sun)), front);
    // the kernel's eye: out until the game is ready
    float lens = smoothstep(101., 97., d)*step(z, 440.), begin = smoothstep(0., .10, sun);
    on = mix(on, mix(.012, 1. + .10*sin(t*1.9) + 2.5*exp(-sun*18.)*(1. - step(1., sun)), begin), lens*step(d, 78.));
    // some rooms go out and come back
    if(cell < .05 && z > 300. && z < 9e4 && lens < .5) on *= .25 + .75*smoothstep(-.1, .1, sin(t*(.25 + cell*6.) + cell*900.));
    on *= mix(1., beat(d), (1. - sky*.7)*(1. - lens));
    // the engines burn, the projections flicker
    // (the flames only: the haze round them stays as it is)
    if(p.y > 655. && p.y < 800. && abs(p.x - 960.) < 220. && sky > .5) on *= 1. + smoothstep(.06, .5, neon)*smoothstep(655., 680., p.y)*smoothstep(800., 770., p.y)*(.10*sin(t*23. + p.x*.05)*sin(t*7.3 + p.x*.02) + .10*sin(p.y*.21 - t*16.) - .06);
    vec4 r1 = vec4(611., 252., 726., 332.), r2 = vec4(1224., 255., 1358., 344.), r3 = vec4(206., 290., 294., 346.), r4 = vec4(1612., 308., 1698., 362.);
    vec4 q = vec4(p, -p); bool card = all(greaterThan(q, vec4(r1.xy, -r1.zw))) || all(greaterThan(q, vec4(r2.xy, -r2.zw))) || all(greaterThan(q, vec4(r3.xy, -r3.zw))) || all(greaterThan(q, vec4(r4.xy, -r4.zw)));
    if(card) on *= 1. + .55*exp(-pow(fract(p.y/90. - t*.35) - .5, 2.)*160.) - .12*step(.97, h(vec2(floor(t*14.), 2.)));
    // it blinks
    vec2 e = p - eye.xy; float shut = smoothstep(.985, 1., sin(t*.93))*smoothstep(.6, 0., abs(fract(t*1.6) - .5));
    if(dot(e, e) < eye.z*eye.z) white *= 1. - step(1. - shut, abs(e.y)/eye.z)*shut;
    vec3 c = (white*mix(1., mix(1.5, 1., sun), front) + neon*tint)*on;
    // the beam that leaves the kernel, far behind it
    float up = clamp((K.y - 30. - p.y)/560., 0., 1.), x = (p.x - 960.)/92.;
    if(z > 455. && p.y < K.y) c += wheel(span.x*.5 + span.z + .22 - turn)*4.5*(exp(-pow(x/.07, 2.))*.9 + exp(-pow(abs(x)/.30, 1.5))*.16)*pow(1. - up, 1.1)*smoothstep(1., .7, abs(x))*smoothstep(.02, .16, sun)*(.92 + .08*sin(p.y*.08 + t*9.));
    // the name lights what is round it: only its halo is taken from here (the letters are set over the picture, below)
    vec2 n = (g - name.xy)/name.zw;
    if(name.z > 0. && all(greaterThan(n, vec2(0.))) && all(lessThan(n, vec2(1.)))){
        vec3 l = texture(L, n).rgb; float a = max(l.r, max(l.g, l.b)); c = mix(c, wheel(.55*n.x*.45 + .28 - turn)*(2.2 + 6.*smoothstep(0., .3, sun)), a*l.r);
    }
    o = vec4(min(c, 60.), 1.);
}`

    // The lines of light that move: segments in the scene's metres, never thinner than a pixel
    const LINES = COMMON + `
layout(location = 0) in vec3 A; layout(location = 1) in vec3 B; layout(location = 2) in vec4 S; uniform vec3 cam;
out float edge, deep; flat out vec4 s; out vec2 at; out float half_;
vec3 seen(vec3 q){ q.z -= cam.x; float c = cos(cam.y), k = sin(cam.y), d = max(q.y*c + q.z*k, .5); return vec3(960. + cam.z*q.x/d, 540. - cam.z*(q.z*c - q.y*k)/d, d); }
void main(){
    vec3 a = seen(A), b = seen(B); float end = float(gl_VertexID & 1), side = float(gl_VertexID >> 1)*2. - 1.;
    vec2 v = b.xy - a.xy; float l = max(length(v), .001); v /= l; vec3 m = mix(a, b, end);
    float w = S.x*cam.z/m.z*view.z, full = max(w, .6) + 1.;
    vec2 p = m.xy + (vec2(-v.y, v.x)*side*full + v*(end*2. - 1.)*.6)/view.z;
    edge = side*full; half_ = max(w, .6); deep = mix(A.y, B.y, end); s = vec4(S.y*min(1., w/.6), S.zw, 0.); at = p;
    vec2 g = (p - view.xy)*view.z + res*.5; gl_Position = vec4(g.x/res.x*2. - 1., 1. - g.y/res.y*2., 0., 1.);
}`
    const GLOW = COMMON + `
in float edge, deep, half_; flat in vec4 s; in vec2 at; out vec4 o;
void main(){
    float d = distance(at, K); if(deep > far(at) + 5.) discard;
    float on = s.z > 1.5 ? mix(.012 + .02*load, 1., smoothstep(0., .22, sun)) + 1.2*exp(-sun*9.)*step(.001, sun) : lit(at, d, .5);
    vec3 tint = s.y < 0. ? vec3(1.) : wheel(span.x*at.x/1920. + span.y*at.y/1080. + span.z + .30*s.y - turn);
    o = vec4(tint*s.x*on*beat(d), clamp(half_ + .5 - abs(edge), 0., 1.));
}`

    const BRIGHT = `#version 300 es
precision highp float; uniform sampler2D I; uniform vec2 px; uniform float cut; out vec4 o;
vec3 one(vec2 u){ vec3 c = texture(I, u).rgb; return cut > .5 ? c*clamp((max(c.r, max(c.g, c.b)) - .8)*.5, 0., 1.) : c; }
void main(){ vec2 u = gl_FragCoord.xy*px; o = vec4((one(u + px*vec2(-.25)) + one(u + px*vec2(.25, -.25)) + one(u + px*vec2(-.25, .25)) + one(u + px*.25))*.25, 1.); }`
    const BLUR = `#version 300 es
precision highp float; uniform sampler2D I; uniform vec2 px, dir; uniform float sigma; out vec4 o;
void main(){
    vec2 u = gl_FragCoord.xy*px; vec3 c = texture(I, u).rgb; float all_ = 1., n = ceil(sigma*2.6);
    for(float i = 1.; i < n; i += 2.){ float a = exp(-i*i/(2.*sigma*sigma)), b = exp(-(i + 1.)*(i + 1.)/(2.*sigma*sigma)), w = a + b; vec2 q = dir*px*(i + b/w); c += (texture(I, u + q).rgb + texture(I, u - q).rgb)*w; all_ += 2.*w; }
    o = vec4(c/all_, 1.);
}`
    const FINISH = COMMON + `
uniform sampler2D I, G1, G2, G3, G4, L; uniform vec4 name, dim; uniform float sung; out vec4 o;
vec3 screen(vec3 c){ return mix(c*12.92, 1.055*pow(max(c, 1e-5), vec3(1./2.4)) - .055, step(.0031308, c)); }
float ease(float x){ x = clamp(x, 0., 1.); return x*x*x*(3. - 2.*x); }
void main(){
    vec2 u = gl_FragCoord.xy/res, g = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y), s = vec2(u.x, 1. - u.y);
    vec3 c = texture(I, u).rgb + .8*(.30*texture(G1, u).rgb + .13*texture(G2, u).rgb + .060*texture(G3, u).rgb + .032*texture(G4, u).rgb);
    // a colour stays itself until it burns, then goes to white
    float m = max(c.r, max(c.g, c.b)), T = 1. - exp(-m*1.15), k = pow(clamp((m - 2.2)/14., 0., 1.), .7)*.85;
    c = screen(clamp(mix(c/max(m, 1e-6)*T, vec3(T), k), 0., 1.));
    // darker behind the words, and toward the corners
    c *= 1. - dim.w*ease((s.y - dim.x)/dim.y)*(1. - ease((abs(s.x - .5) - dim.z)/.16));
    c *= 1. - 1.1*clamp(length((s - .5)*vec2(1.1, .9)) - .42, 0., 1.);
    c = clamp((c - .015)/.985, 0., 1.);
    vec2 n = (g - name.xy)/name.zw;
    if(name.z > 0. && all(greaterThan(n, vec2(0.))) && all(lessThan(n, vec2(1.)))){
        // red: the letters. Green and blue: the two halves of the O, both of them its centre
        vec3 l = texture(L, n).rgb; vec3 light = wheel(.55*n.x*.45 + .28 - turn); light = screen(light/max(light.r, max(light.g, light.b)));
        float day = smoothstep(0., .25, sun);
        c = mix(c, mix(light, vec3(1.), mix(.45, mix(1., .62, smoothstep(.35, 1., (n.y*124. - 12.)/100.)), day)*mix(.8, 1., day)), l.r);
        float dot_ = min(l.g, l.b); vec2 e = (n - vec2(name_o.x, name_o.y))*name.zw; float a = degrees(atan(-e.y, e.x));
        float first = step(mod(216. - a, 360.), 162.*clamp(sung*2., 0., 1.)), then = step(mod(36. - a, 360.), 162.*clamp(sung*2. - 1., 0., 1.));
        vec3 up = wheel(.12 - turn), low = wheel(.52 - turn); up = screen(up/max(up.r, max(up.g, up.b))); low = screen(low/max(low.r, max(low.g, low.b)));
        c = mix(c, mix(vec3(.22), up, first), l.g*(1. - dot_)); c = mix(c, mix(vec3(.22), low, then), l.b*(1. - dot_)); c = mix(c, vec3(mix(.25, 1., day)), dot_);
    }
    o = vec4(c + (h(g + fract(t)*61.) - .5)/255., 1.);
}`

    // KERNOVA's letters, drawn for it: capitals 100 high, y up. The O is the kernel's eye
    const LETTERS = {
        width: 844,
        letters: 'M0 100L19 100L19 0L0 0ZM29 50L79 0L107 0L57 50L107 100L79 100ZM128 0L224 0L205 19L128 19ZM128 40.5L202 40.5L192.5 50L202 59.5L128 59.5ZM128 81L205 81L224 100L128 100ZM249 0L327 0L349 22L349 42L327 64L249 64L249 45L319 45L330 36L330 27L321 19L249 19ZM249 100L268 100L268 74L249 74ZM297 74L325 74L351 100L323 100ZM376 100L395 100L395 0L376 0ZM404 0L404 29L454 100L482 100L482 0L463 0L463 71L413 0ZM632 0L658 0L691 67L724 0L750 0L701 100L681 100ZM726 100L752 100L785 33L818 100L844 100L795 0L775 0Z',
        upper: 'M597.1 3.077L591.3 -0.6048L585.2 -3.585L578.7 -5.822L572.1 -7.286L565.3 -7.955L558.4 -7.821L551.7 -6.886L545.1 -5.161L538.7 -2.672L532.7 0.5469L527.1 4.452L522 8.988L517.5 14.09L513.5 19.7L510.3 25.72L507.8 32.08L506.1 38.68L505.2 45.45L505 52.28L505.7 59.07L507.2 65.74L509.4 72.2L512.4 78.34L516.1 84.09L528.2 75.27L525.5 71.01L523.3 66.46L521.6 61.67L520.5 56.73L520 51.69L520.1 46.63L520.8 41.61L522.1 36.71L523.9 32L526.3 27.53L529.2 23.38L532.6 19.59L536.4 16.23L540.5 13.34L545 10.95L549.7 9.105L554.6 7.826L559.6 7.133L564.7 7.033L569.7 7.529L574.7 8.614L579.5 10.27L584 12.48L588.3 15.21Z',
        lower: 'M528.9 96.92L534.7 100.6L540.8 103.6L547.3 105.8L553.9 107.3L560.7 108L567.6 107.8L574.3 106.9L580.9 105.2L587.3 102.7L593.3 99.45L598.9 95.55L604 91.01L608.5 85.91L612.5 80.3L615.7 74.28L618.2 67.92L619.9 61.32L620.8 54.55L621 47.72L620.3 40.93L618.8 34.26L616.6 27.8L613.6 21.66L609.9 15.91L597.8 24.73L600.5 28.99L602.7 33.54L604.4 38.33L605.5 43.27L606 48.31L605.9 53.37L605.2 58.39L603.9 63.29L602.1 68L599.7 72.47L596.8 76.62L593.4 80.41L589.6 83.77L585.5 86.66L581 89.05L576.3 90.9L571.4 92.17L566.4 92.87L561.3 92.97L556.3 92.47L551.3 91.39L546.5 89.73L542 87.52L537.7 84.79Z',
        dot: 'M587 50A24 24 0 1 1 539 50A24 24 0 1 1 587 50Z',
    }

    const ease = (x) => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(- 2 * x + 2, 3) / 2

    /** The point of the scene seen at (x, y) of the 1920 x 1080 view, `far` metres away. */
    const seen = (x, y, far) =>
    {
        const c = Math.cos(CAMERA.pitch), s = Math.sin(CAMERA.pitch), u = (x - 960) / CAMERA.f, v = (540 - y) / CAMERA.f
        const k = far / (c - v * s)
        return [ u * k, far, CAMERA.z + (s + v * c) * k ]
    }
    const curve = (points, u) =>
    {
        const at = Math.max(0, Math.min(0.99999, u)) * (points.length - 1), k = Math.floor(at), x = at - k
        const [ a, b, c, d ] = [ points[Math.max(k - 1, 0)], points[k], points[k + 1], points[Math.min(k + 2, points.length - 1)] ]
        return [ 0, 1, 2 ].map((i) => 0.5 * (2 * b[i] + (c[i] - a[i]) * x + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * x * x + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * x * x * x))
    }
    const dice = (seed) => () => { seed = seed * 16807 % 2147483647; return seed / 2147483647 }

    // radius, half width, tilt (x then y), clamps, hue, turns per second
    const RINGS = [ [ 42, 0.42, 1.44, 0.10, 6, 0.5, 0.022 ], [ 60, 0.62, - 0.20, 0.20, 8, 0, - 0.014 ], [ 80, 0.42, - 0.15, - 0.10, 10, 1, 0.010 ] ]
    const LANES = [
        { path: [ [ - 60, 250, 900 ], [ 420, 300, 760 ], [ 760, 235, 560 ], [ 1150, 210, 520 ], [ 1500, 275, 700 ], [ 1990, 190, 900 ] ], ships: 110, size: 1.5, hues: [ 0, 0.5 ], seconds: 95, seed: 11 },
        { path: [ [ 1990, 330, 1100 ], [ 1420, 372, 900 ], [ 960, 330, 640 ], [ 500, 395, 900 ], [ - 60, 400, 1100 ] ], ships: 90, size: 1.8, hues: [ 1, 0.5 ], seconds: 120, seed: 29 },
    ].map((lane) =>
    {
        const roll = dice(lane.seed), wide = () => (roll() + roll() + roll() - 1.5) * 1.6
        return { ...lane, path: lane.path.map((one) => seen(...one)), ships: Array.from({ length: lane.ships }, () => ({ at: roll(), x: wide() * lane.size * 1.2, z: wide() * lane.size * 0.8, long: lane.size * (1.6 + 2.9 * roll()), hue: lane.hues[roll() < 0.75 ? 0 : 1] })) }
    })
    // Light running along the rails: two ways in from us, two between the islands
    const RAILS = [
        { path: [ [ 1990, 900, 60 ], [ 1640, 760, 130 ], [ 1330, 640, 260 ], [ 1130, 585, 360 ] ], wide: 0.42, seconds: 11, runs: 2 },
        { path: [ [ 620, 575, 372 ], [ 300, 640, 330 ], [ - 80, 700, 300 ] ], wide: 0.7, seconds: 14, runs: 1 },
    ].map((rail) => ({ ...rail, path: rail.path.map((one) => seen(...one)) }))

    /** Draws on `canvas` and returns what takes the page's messages. `say` is told 'drawn' (first picture) or 'failed'. `fine`: always at full size (captures). */
    function kdKernova(canvas, { base, width, height, density, still, fine }, say)
    {
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false })
        const deep = gl && (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
        const programs = {}
        const build = (name, vertex, fragment) =>
        {
            const program = gl.createProgram()
            for(const [ kind, source ] of [ [ gl.VERTEX_SHADER, vertex ], [ gl.FRAGMENT_SHADER, fragment ] ])
            {
                const shader = gl.createShader(kind)
                gl.shaderSource(shader, source)
                gl.compileShader(shader)
                gl.attachShader(program, shader)
            }
            gl.linkProgram(program)
            if(!gl.getProgramParameter(program, gl.LINK_STATUS))
                return false
            const at = {}
            for(let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--)
            {
                const one = gl.getActiveUniform(program, i).name
                at[one] = gl.getUniformLocation(program, one)
            }
            programs[name] = { program, at }
            return true
        }
        const O = 'const vec2 name_o = vec2(0.66706, 0.50000);'
        if(!deep || !build('scene', FULL, SCENE) || !build('lines', LINES, GLOW) || !build('bright', FULL, BRIGHT) || !build('blur', FULL, BLUR) || !build('finish', FULL, FINISH.replace('out vec4 o;', 'out vec4 o; ' + O)))
        {
            say('failed')
            return () => {}
        }

        // Textures: one unit each, for good
        const UNITS = { W: 0, N: 1, H: 2, Z: 3, L: 4, I: 5, G1: 6, G2: 7, G3: 8, G4: 9 }
        const texture = (unit, filter) =>
        {
            const one = gl.createTexture()
            gl.activeTexture(gl.TEXTURE0 + unit)
            gl.bindTexture(gl.TEXTURE_2D, one)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
            return one
        }
        // (depths are numbers: never a mix of two of them)
        const plates = { W: texture(0, gl.LINEAR), N: texture(1, gl.LINEAR), H: texture(2, gl.LINEAR), Z: texture(3, gl.NEAREST), L: texture(4, gl.LINEAR) }
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
        const use = (name) =>
        {
            const { program, at } = programs[name]
            gl.useProgram(program)
            return at
        }
        for(const name in programs)
        {
            const at = use(name)
            for(const unit in UNITS)
                if(at[unit]) gl.uniform1i(at[unit], UNITS[unit])
        }

        // The picture in full light, then four sizes of it for the glow, each with a spare to blur through
        const target = (unit) => ({ unit, texture: texture(unit, gl.LINEAR), frame: gl.createFramebuffer() })
        const picture = target(5), levels = [ 6, 7, 8, 9 ].map((unit, i) => ({ on: target(unit), spare: target(10 + i) }))
        const fit = (one, w, h) =>
        {
            one.w = Math.max(1, Math.floor(w))
            one.h = Math.max(1, Math.floor(h))
            gl.activeTexture(gl.TEXTURE0 + one.unit)
            gl.bindTexture(gl.TEXTURE_2D, one.texture)
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, one.w, one.h, 0, gl.RGBA, gl.HALF_FLOAT, null)
            gl.bindFramebuffer(gl.FRAMEBUFFER, one.frame)
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, one.texture, 0)
        }

        const MOST = 1400, SIZE = 10, segments = new Float32Array(MOST * SIZE), buffer = gl.createBuffer(), lines = gl.createVertexArray(), none = gl.createVertexArray()
        gl.bindVertexArray(lines)
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.bufferData(gl.ARRAY_BUFFER, segments.byteLength, gl.DYNAMIC_DRAW)
        for(const [ i, size, from ] of [ [ 0, 3, 0 ], [ 1, 3, 3 ], [ 2, 4, 6 ] ])
        {
            gl.enableVertexAttribArray(i)
            gl.vertexAttribPointer(i, size, gl.FLOAT, false, SIZE * 4, from * 4)
            gl.vertexAttribDivisor(i, 1)
        }

        // The plates of the framing in use; the other one is fetched only if the screen is turned
        const images = {}
        const image = (url) => images[url] ??= fetch(url).then((answer) =>
        {
            if(!answer.ok)
                throw new Error(url)
            return answer.blob()
        }).then((blob) => createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))
        let set = null, asked = null, dirty = true
        const upload = (name, source) =>
        {
            gl.activeTexture(gl.TEXTURE0 + UNITS[name])
            gl.bindTexture(gl.TEXTURE_2D, plates[name])
            name === 'L' ? gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source) : gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, source)
            dirty = true
        }
        const dress = async (next) =>
        {
            asked = next
            const all = await Promise.all([ 'white', 'neon', 'hue', 'depth' ].map((name) => image(`${base}${next.folder}${name}.webp`)))
            if(asked !== next)
                return
            all.forEach((one, i) => upload('WNHZ'[i], one))
            set = next
        }

        let sharp = 1, scale = 1, running = true, shown = true, told = false
        let load = 0, sun = 0, starting = null, words = null
        const began = performance.now()

        // The name, at the size it has on this screen (`words`: its place in the page's pixels)
        const letter = () =>
        {
            if(!words || !(words[2] >= 1))
                return
            const w = Math.min(2048, Math.max(2, Math.round(words[2] * scale))), h = Math.max(2, Math.round(w * words[3] / words[2]))
            const sheet = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : new OffscreenCanvas(w, h)
            const pen = sheet.getContext('2d')
            pen.fillRect(0, 0, w, h)
            pen.scale(w / LETTERS.width, h / 124)
            pen.translate(0, 12)
            pen.globalCompositeOperation = 'lighter'
            for(const [ color, path ] of [ [ '#f00', LETTERS.letters ], [ '#0f0', LETTERS.upper ], [ '#00f', LETTERS.lower ], [ '#0ff', LETTERS.dot ] ])
            {
                pen.fillStyle = color
                pen.fill(new Path2D(path))
            }
            upload('L', sheet)
        }

        const size = (w, h) =>
        {
            width = w
            height = h
            // (the plates are 2560 wide: more pixels than that would show little more)
            scale = Math.min(density, 2, 2560 / Math.max(w, h)) * sharp
            canvas.width = Math.max(1, Math.round(w * scale))
            canvas.height = Math.max(1, Math.round(h * scale))
            fit(picture, canvas.width, canvas.height)
            levels.forEach((level, i) => { for(const one of [ level.on, level.spare ]) fit(one, canvas.width / (2 << i), canvas.height / (2 << i)) })
            const next = w / h < UPRIGHT ? SETS.tall : SETS.wide
            if(next !== asked)
                dress(next).catch(() => { if(!told) say('failed') })
            letter()
            dirty = true
        }

        const look = (zoom) =>
        {
            const [ x, y, w, h ] = set.box, W = canvas.width, H = canvas.height, k = Math.max(W / w, H / h) * zoom
            // Upright: the kernel stays near the top, what the screen has more of goes under the name
            const middle = set === SETS.tall ? Math.max(y + H / k / 2, Math.min(y + h - H / k / 2, 560)) : y + h / 2
            return [ x + w / 2, middle, k ]
        }

        const trace = (t, spin) =>
        {
            let n = 0
            const add = (a, b, wide, power, hue, kind) => { if(n < MOST) segments.set([ ...a, ...b, wide, power, hue, kind ], n++ * SIZE) }
            for(const [ r, wide, tx, ty, clamps, hue, speed ] of RINGS)
            {
                const [ cx, sx, cy, sy ] = [ Math.cos(tx), Math.sin(tx), Math.cos(ty), Math.sin(ty) ]
                const on = (a, k) => { const x = Math.cos(a) * k, y = Math.sin(a) * k, Y = y * cx, Z = y * sx; return [ KERNEL[0] + x * cy + Z * sy, KERNEL[1] + Y, KERNEL[2] - x * sy + Z * cy ] }
                const from = spin * speed * 2 * Math.PI, part = 2 * Math.PI / clamps, gap = wide * 5 / r, cuts = Math.round(150 / clamps)
                for(let c = 0; c < clamps; c++) for(let i = 0; i < cuts; i++)
                {
                    const a = from + c * part + gap / 2 + (part - gap) * i / cuts
                    add(on(a, r), on(a + (part - gap) / cuts, r), wide, 25, hue, 2)
                }
                // the wide ring is graduated, like an instrument
                if(r === 60)
                    for(let i = 0; i < 120; i++) if(i % 30 > 3)
                        add(on(from + i * Math.PI / 60, i % 5 ? 55.7 : 54), on(from + i * Math.PI / 60, 57.2), 0.16, 9, hue, 2)
            }
            for(const lane of LANES) for(const ship of lane.ships)
            {
                const u = (ship.at + t / lane.seconds) % 1, a = curve(lane.path, u), b = curve(lane.path, u + 0.004), l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1
                const p = [ a[0] + ship.x, a[1], a[2] + ship.z ]
                add(p, p.map((x, i) => x + (b[i] - a[i]) / l * ship.long), lane.size * 0.24, 25, ship.hue, 1)
            }
            for(const rail of RAILS) for(let run = 0; run < rail.runs; run++) for(let i = 0; i < 14; i++)
            {
                const head = (t / rail.seconds + run / rail.runs) % 1.12, u = head - i * 0.006, v = u - 0.006
                if(v < 0 || u > 1) continue
                const a = curve(rail.path, u), b = curve(rail.path, v)
                add(a, b, rail.wide * 0.5, 14 * (1 - i / 14), - 1, 1)
            }
            return n
        }

        const quad = (to, name, set_) =>
        {
            gl.bindFramebuffer(gl.FRAMEBUFFER, to?.frame ?? null)
            gl.viewport(0, 0, to?.w ?? canvas.width, to?.h ?? canvas.height)
            set_(use(name))
            gl.drawArrays(gl.TRIANGLES, 0, 3)
        }
        const read = (at, one) =>
        {
            gl.uniform1i(at.I, one.unit)
        }

        const draw = (now) =>
        {
            const t = still ? 8 : (now - began) / 1000, turn = still ? 0 : Date.now() / 1000 / TURN % 1
            const eye = look(still ? 1 : 1.04 - 0.04 * ease(Math.min(1, t / 16)) + 0.008 * Math.sin(t * 0.21))
            const place = words ? words.map((x) => x * scale) : [ 0, 0, 0, 0 ]
            const share = (at) =>
            {
                gl.uniform4f(at.box, ...set.box)
                gl.uniform3f(at.view, ...eye)
                gl.uniform3f(at.span, ...set.span)
                gl.uniform2f(at.res, canvas.width, canvas.height)
                gl.uniform1f(at.t, t)
                gl.uniform1f(at.turn, turn)
                gl.uniform1f(at.load, load)
                gl.uniform1f(at.sun, sun)
                if(at.name) gl.uniform4f(at.name, ...place)
            }
            gl.bindVertexArray(none)
            quad(picture, 'scene', (at) => { share(at); gl.uniform4f(at.bot, ...set.bot); gl.uniform3f(at.eye, ...set.eye) })

            const count = trace(t, still ? 0 : t), at = use('lines')
            share(at)
            gl.uniform3f(at.cam, CAMERA.z, CAMERA.pitch, CAMERA.f)
            gl.bindVertexArray(lines)
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, segments, 0, count * SIZE)
            gl.enable(gl.BLEND)
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count)
            gl.disable(gl.BLEND)
            gl.bindVertexArray(none)

            let from = picture
            const wide = eye[2] * 1920 / 1920
            levels.forEach(({ on, spare }, i) =>
            {
                quad(on, 'bright', (at) => { read(at, from); gl.uniform2f(at.px, 1 / on.w, 1 / on.h); gl.uniform1f(at.cut, i ? 0 : 1) })
                from = on
            })
            // (blurred once all four are taken: each size starts from the sharp one above it)
            levels.forEach(({ on, spare }, i) =>
            {
                const sigma = Math.max(0.7, [ 1.8, 3.2, 5, 8 ][i] * wide)
                quad(spare, 'blur', (at) => { read(at, on); gl.uniform2f(at.px, 1 / on.w, 1 / on.h); gl.uniform2f(at.dir, 1, 0); gl.uniform1f(at.sigma, sigma) })
                quad(on, 'blur', (at) => { read(at, spare); gl.uniform2f(at.px, 1 / on.w, 1 / on.h); gl.uniform2f(at.dir, 0, 1); gl.uniform1f(at.sigma, sigma) })
            })
            quad(null, 'finish', (at) =>
            {
                share(at)
                gl.uniform1f(at.sung, sun > 0 ? 1 : load)
                set === SETS.tall ? gl.uniform4f(at.dim, 0.56, 0.10, 0.5, 0.62) : gl.uniform4f(at.dim, 0.62, 0.16, 0.24, 0.55)
            })
        }

        // A machine without a graphics card: fewer pixels, then fewer pictures, so that the game loads as fast as before
        let costs = [], checks = 0, pause = 0, last = - Infinity
        const measure = (now) =>
        {
            const start = performance.now()
            draw(now)
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
            costs.push(performance.now() - start)
            if(costs.length < 3)
                return
            const cost = Math.min(...costs)
            costs = []
            checks++
            if(cost > 24 && sharp > 0.45)
            {
                sharp = Math.max(0.45, sharp * Math.max(0.5, Math.sqrt(20 / cost)))
                size(width, height)
                draw(now)
            }
            else
                checks = 9
            pause = cost > 24 ? cost * 3 : 0
        }

        const frame = (now) =>
        {
            if(!running)
                return
            requestAnimationFrame(frame)
            if(!set || !shown || now - last < pause)
                return
            if(starting === true)
                starting = now
            if(typeof starting === 'number')
            {
                sun = still ? 1 : Math.min(1, Math.max(0.0011, (now - starting) / START))
                dirty = true
                if(sun === 1)
                    starting = null
            }
            if(still && !dirty)
                return
            dirty = false
            last = now
            checks < 4 && told && !fine ? measure(now) : draw(now)
            if(!told)
            {
                told = true
                say('drawn')
            }
        }

        // (a phone may take the graphics card back from a page left aside)
        canvas.addEventListener('webglcontextlost', () => { if(running) say('failed') })
        size(width, height)
        requestAnimationFrame(frame)
        return (message) =>
        {
            if(message.load !== undefined) { load = message.load; dirty = true }
            if(message.words) words = message.words
            if(message.size) size(...message.size)
            else if(message.words) { letter(); dirty = true }
            if(message.start && !sun) starting = true
            if(message.shown !== undefined) { shown = message.shown; dirty = true }
            if(message.stop)
            {
                running = false
                gl.getExtension('WEBGL_lose_context')?.loseContext()
            }
        }
    }

    if(typeof document === 'undefined')
    {
        let tell = null
        self.onmessage = ({ data }) => { data.canvas ? tell = kdKernova(data.canvas, data, (word) => self.postMessage(word)) : tell?.(data) }
    }
    else
        window.kdKernova = kdKernova
})()
