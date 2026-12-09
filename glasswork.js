"use strict";var MuseumGlasswork=(()=>{var S=Object.defineProperty;var D=Object.getOwnPropertyDescriptor;var W=Object.getOwnPropertyNames;var O=Object.prototype.hasOwnProperty;var F=(a,e)=>{for(var t in e)S(a,t,{get:e[t],enumerable:!0})},U=(a,e,t,r)=>{if(e&&typeof e=="object"||typeof e=="function")for(let i of W(e))!O.call(a,i)&&i!==t&&S(a,i,{get:()=>e[i],enumerable:!(r=D(e,i))||r.enumerable});return a};var H=a=>U(S({},"__esModule",{value:!0}),a);var V={};F(V,{GLASSWORK_FRAGMENT_SHADER:()=>p,Glasswork:()=>g,MAX_SHAPES:()=>m,defaultGlassSettings:()=>c,defaultLightAngle:()=>E,defaultTint:()=>k,glassPresets:()=>N,mergeSettings:()=>u});var z=`#version 300 es
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}
`,R=`#version 300 es
precision highp float;
uniform sampler2D uBackdrop;
uniform vec2 uSize;
out vec4 fragColor;
void main() {
  vec2 uv = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) / uSize;
  fragColor = vec4(texture(uBackdrop, clamp(uv, 0.0, 1.0)).rgb, 1.0);
}
`,G=["uSize","uBounds","uTint","uOptics","uLight","uSurface","uLens","uShape0","uMeta0","uShape1","uMeta1","uShape2","uMeta2","uShape3","uMeta3","uBackdrop"],A=["uSize","uBackdrop"];function I(a,e,t,r){let i=a.createShader(e);if(!i)throw new Error(`glasswork: the driver refused to create the ${r} shader`);if(a.shaderSource(i,t),a.compileShader(i),!a.getShaderParameter(i,a.COMPILE_STATUS)){let n=a.getShaderInfoLog(i)??"(no info log)";throw a.deleteShader(i),new Error(`glasswork: ${r} shader failed to compile
${n}`)}return i}function C(a){return I(a,a.VERTEX_SHADER,z,"vertex")}function y(a,e,t,r,i){let n=I(a,a.FRAGMENT_SHADER,t,r),s=a.createProgram();if(!s)throw a.deleteShader(n),new Error(`glasswork: the driver refused to create the ${r} program`);if(a.attachShader(s,e),a.attachShader(s,n),a.linkProgram(s),a.detachShader(s,e),a.detachShader(s,n),a.deleteShader(n),!a.getProgramParameter(s,a.LINK_STATUS)){let d=a.getProgramInfoLog(s)??"(no info log)";throw a.deleteProgram(s),new Error(`glasswork: ${r} program failed to link
${d}`)}let o={};for(let d of i)o[d]=a.getUniformLocation(s,d);return{program:s,uniforms:o}}function _(a){let e=a.createTexture();if(!e)throw new Error("glasswork: the driver refused to create the backdrop texture");return a.bindTexture(a.TEXTURE_2D,e),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_WRAP_S,a.CLAMP_TO_EDGE),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_WRAP_T,a.CLAMP_TO_EDGE),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MIN_FILTER,a.LINEAR),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MAG_FILTER,a.LINEAR),a.bindTexture(a.TEXTURE_2D,null),e}function P(a){let e=a,t=e.naturalWidth??e.videoWidth??e.displayWidth??e.width??0,r=e.naturalHeight??e.videoHeight??e.displayHeight??e.height??0;return{width:t,height:r}}var p=`#version 300 es

// Glasswork. WebGL2 port of shaders/glasswork.flutter.frag.
//
// A real refracting glass material, not a blur. It reads a backdrop texture
// (whatever is meant to appear behind the glass) and writes PREMULTIPLIED
// colour. Writing vec4(0.0) means "nothing here", which is how the pass stays
// cheap outside the glass shapes and how the result can be blended straight
// over a page with ONE / ONE_MINUS_SRC_ALPHA.
//
// COORDINATES. Every length below is in DEVICE PIXELS of the drawing buffer,
// which is what gl_FragCoord reports. The host scales logical (CSS) lengths by
// the device pixel ratio before packing them, exactly as the Flutter host
// scales by MediaQuery.devicePixelRatio. Do not "simplify" either side back to
// CSS pixels: on a 2x display every length here would then be half of what it
// should be, and the bevel would be the first thing to look wrong.
//
// THE FROST IS NOT IN HERE. In the Flutter original it is a real separable
// Gaussian run as its own backdrop layer underneath, so this shader reads an
// already-blurred backdrop with a single tap. On the web the equivalent is to
// blur the source before handing it over (a CSS filter on the element you
// snapshot, or a pre-blurred offscreen canvas). A gather inside this shader is
// the wrong trade: the 21-tap spiral that once lived here left visible speckle
// across the whole surface and still let text read straight through.
//
// Technique credits (re-implemented, nothing copied verbatim):
//   - Rounded-rect SDF and smooth union: Inigo Quilez, via
//     liquid_glass_renderer (MIT, Tim Lehmann) and oc_liquid_glass (MIT,
//     Arnold Buchmueller).
//   - Bevel height profile, SDF-derived 3D normal, rational rim falloff,
//     background-tinted highlight and the multiply/screen tint:
//     liquid_glass_renderer.
//   - Screen-space shape packing, group bounds early-out and the platform-view
//     alpha guard: oc_liquid_glass.
//   - The bounded Snell displacement, the rim's height-profile mask and
//     compositing the rim as a mix rather than an add: liquid_glass_easy (MIT,
//     Ahmed Gamil, research/ahmeedgamil-liquid-glass-easy).
//
// Original to glasswork: the two-channel (body + lens) distance field, so an
// inner shape such as a selection capsule can live INSIDE an outer one and
// still refract and morph as part of the same slab of glass.
//
// PORTING NOTES, the whole diff against the Flutter source:
//   1. #version 320 es becomes #version 300 es (WebGL2's GLSL level).
//   2. flutter/runtime_effect.glsl and FlutterFragCoord() are gone. See the
//      Y-axis note at the top of main(); it is the one behavioural trap.
//   3. Flutter packs every uniform into one flat float buffer indexed by
//      declaration order, so the original documents its indices. WebGL looks
//      uniforms up by name, so the indices are only kept as comments and the
//      names and semantics are unchanged.
//   4. toUv drops the IMPELLER_TARGET_OPENGLES flip; see toUv.
// The math is otherwise byte-for-byte the same, deliberately. This shader is
// tuned, not derived, and a port that "improves" it is a different material.

precision highp float;

#define MAX_SHAPES 4
#define FAR 1.0e9
#define UNSET 1.0e8

const vec3 kLuma = vec3(0.2126, 0.7152, 0.0722);

// ---------------------------------------------------------------------------
// Uniforms. The index comments are the Flutter setFloat slots, kept so the two
// ports can be diffed against each other and against a host that drives both.
// All lengths arrive in DEVICE pixels.
// ---------------------------------------------------------------------------

uniform vec2 uSize;      // 0,1   drawing buffer size in device pixels
uniform vec4 uBounds;    // 2..5  group bounds (left, top, right, bottom)
uniform vec4 uTint;      // 6..9  tint rgb + strength
uniform vec4 uOptics;    // 10..13 thickness, refractiveIndex, blend, chromatic
uniform vec4 uLight;     // 14..17 lightDir.x, lightDir.y, intensity, ambient
uniform vec4 uSurface;   // 18..21 saturation, refractStrength, rimWidth, count
uniform vec4 uLens;      // 22..25 lensThickness, lensStrength, lensBright, aa

uniform vec4 uShape0;    // 26..29 center.xy, size.xy
uniform vec2 uMeta0;     // 30,31  cornerRadius, role (0 body, 1 lens)
uniform vec4 uShape1;    // 32..35
uniform vec2 uMeta1;     // 36,37
uniform vec4 uShape2;    // 38..41
uniform vec2 uMeta2;     // 42,43
uniform vec4 uShape3;    // 44..47
uniform vec2 uMeta3;     // 48,49

uniform sampler2D uBackdrop;

out vec4 fragColor;

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

vec4 shapeAt(int i) {
  return (i == 0) ? uShape0 : (i == 1) ? uShape1 : (i == 2) ? uShape2 : uShape3;
}

vec2 metaAt(int i) {
  return (i == 0) ? uMeta0 : (i == 1) ? uMeta1 : (i == 2) ? uMeta2 : uMeta3;
}

// Signed distance to a rounded rectangle. Negative inside.
float sdRoundRect(vec2 p, vec2 halfSize, float radius) {
  float r = min(radius, min(halfSize.x, halfSize.y));
  vec2 q = abs(p) - halfSize + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

// Quadratic smooth union. The blend width k is what makes two nearby shapes
// grow a liquid neck between them instead of two hard outlines.
float smoothUnion(float a, float b, float k) {
  if (k <= 0.0) {
    return min(a, b);
  }
  float e = max(k - abs(a - b), 0.0);
  return min(a, b) - e * e * 0.25 / k;
}

// Evaluates both distance fields at once.
//
// body: the outer material (the bar, the button). Drives the mask, the outer
//       bevel and the outer rim.
// lens: shapes that sit INSIDE the body (the selection capsule). A plain union
//       would swallow these, since min() of an inner shape and its container is
//       just the container, so they get their own field and become a second,
//       inner bevel. Lenses smooth-union with each other, which is what lets a
//       selection blob flow between items rather than snap.
void sceneSdf(vec2 p, int count, float k, out float body, out float lens) {
  body = FAR;
  lens = FAR;
  for (int i = 0; i < MAX_SHAPES; ++i) {
    if (i >= count) {
      break;
    }
    vec4 s = shapeAt(i);
    vec2 m = metaAt(i);
    float d = sdRoundRect(p - s.xy, s.zw * 0.5, m.x);
    if (m.y < 0.5) {
      body = (body > UNSET) ? d : smoothUnion(body, d, k);
    } else {
      lens = (lens > UNSET) ? d : smoothUnion(lens, d, k);
    }
  }
}

// Central differences over one device pixel, normalised. Both gradients come
// out of the same four evaluations. Central differences rather than
// dFdx/dFdy: the field is analytic, and derivative instructions after the
// early-out branches above would be formally undefined.
//
// Normalising matters. A raw smoothUnion gradient is shorter than unit length
// in the neck between two shapes, and the displacement below is a length along
// this vector, so an un-normalised gradient would quietly weaken the lensing
// exactly where two shapes merge.
void sceneGradients(vec2 p, int count, float k, out vec2 gBody, out vec2 gLens) {
  float bxm, lxm, bxp, lxp, bym, lym, byp, lyp;
  sceneSdf(p - vec2(1.0, 0.0), count, k, bxm, lxm);
  sceneSdf(p + vec2(1.0, 0.0), count, k, bxp, lxp);
  sceneSdf(p - vec2(0.0, 1.0), count, k, bym, lym);
  sceneSdf(p + vec2(0.0, 1.0), count, k, byp, lyp);

  vec2 rawBody = vec2(bxp - bxm, byp - bym) * 0.5;
  vec2 rawLens = vec2(lxp - lxm, lyp - lym) * 0.5;

  float lenBody = length(rawBody);
  float lenLens = length(rawLens);
  gBody = (lenBody > 1.0e-4) ? rawBody / lenBody : vec2(0.0);
  gLens = (lenLens > 1.0e-4) ? rawLens / lenLens : vec2(0.0);
}

// ---------------------------------------------------------------------------
// Optics
// ---------------------------------------------------------------------------

// How far below the surface a point sits, as 0 right at the rim and 1 once the
// bevel has flattened out. Everything past \`thickness\` in is flat interior.
float bevelDepth(float sd, float thickness) {
  if (sd >= 0.0 || thickness <= 0.0) {
    return 1.0;
  }
  return clamp(-sd / thickness, 0.0, 1.0);
}

// The bevel is a quarter circle: standing on edge at the rim, lying flat by
// \`thickness\` in. The in-plane direction is the SDF gradient, the tilt is the
// height profile. \`grad\` is already unit length, so this is too.
vec3 surfaceNormal(vec2 grad, float h) {
  return vec3(grad * sqrt(max(0.0, 1.0 - h * h)), h);
}

// Snell refraction through that bevel, as a displacement in device pixels.
// Zero across the flat interior and largest at the rim, where the surface is
// steepest.
//
// The ray bends toward the surface normal on the way in, so at the rim it ends
// up travelling INWARD and the sample is taken from further inside the shape.
// That is what makes an edge magnify: the interior is stretched out to meet
// the outline. It is the opposite of what an unbent sample would show, and
// getting the sign wrong gives a shape that appears to squash its surroundings
// into the border instead.
//
// WHAT IS DELIBERATELY MISSING IS THE DIVIDE. The textbook next step is to walk
// the bent ray down to the backdrop plane, which divides by the ray's z
// component. That component goes to zero at grazing incidence near the rim, so
// the displacement ran to thousands of pixels: samples left the shape entirely
// and dragged in saturated content from across the screen, the mapping folded
// back on itself so the interior showed a mirrored smear, and the red and blue
// taps landed far enough apart to read as a rainbow. Scaling the bent ray by a
// finite depth instead keeps it bounded by construction.
//
// Even bounded, the mapping is only one to one while the displacement grows
// slower than the depth it is measured over, hence the ceiling on \`strength\`.
vec2 refractionOffset(
  vec2 grad,
  float sd,
  float thickness,
  float ior,
  float strength
) {
  float h = bevelDepth(sd, thickness);
  if (h >= 1.0 || strength <= 0.0) {
    return vec2(0.0);
  }
  vec3 incident = vec3(0.0, 0.0, -1.0);
  vec3 bent = refract(incident, surfaceNormal(grad, h), 1.0 / max(ior, 1.0));
  // Tapered to nothing at the inner edge of the bevel so the flat interior
  // stays continuous with it rather than stepping.
  return bent.xy * (thickness * min(strength, 1.2) * (1.0 - h));
}

// ---------------------------------------------------------------------------
// Backdrop sampling
// ---------------------------------------------------------------------------

// \`px\` is a TOP-LEFT device pixel, the space main() converts gl_FragCoord into.
//
// There is no flip here, and that is not an oversight. The host uploads the
// backdrop with UNPACK_FLIP_Y_WEBGL left at its default of false, so texel row
// zero is source row zero, which is the TOP row of the image. Dividing a
// top-left pixel by uSize therefore already lands on the right texel. Flipping
// again would sample the backdrop upside down while the shapes stayed upright,
// which does not read as a flipped image: it reads as a refraction that drags
// in content from nowhere. The Flutter original needs its own flip here only
// because Impeller's GLES backend hands it a bottom-up texture.
//
// uSize is the drawing buffer size rather than the natural size of the source,
// so the backdrop is stretched to fill the canvas. Fitting or cropping belongs
// to the caller, which can draw the source into an offscreen canvas first.
vec2 toUv(vec2 px) {
  vec2 uv = px / uSize;
  return clamp(uv, 0.0, 1.0);
}

// Dispersion: red bends further than blue. The split is proportional to the
// refraction displacement, so it is zero across the flat interior, and it is
// capped, because real edge dispersion is a hairline and anything wider reads
// as an oil slick rather than as glass.
//
// One tap per channel. The backdrop this reads is expected to be pre-blurred
// when frost is wanted, which is both far better looking and far cheaper than
// any gather that would fit in here: the hand-rolled 21-tap spiral this
// replaced left visible speckle over the whole surface and still let text read
// straight through.
vec4 sampleGlass(vec2 px, vec2 displacement, float chromatic) {
  vec4 base = texture(uBackdrop, toUv(px));
  if (chromatic <= 0.0) {
    return base;
  }
  vec2 spread = displacement * chromatic;
  float width = length(spread);
  // Below a third of a pixel the split is invisible, so skip both extra taps.
  // That is the whole flat interior of every shape.
  if (width < 0.35) {
    return base;
  }
  if (width > 3.0) {
    spread *= 3.0 / width;
  }
  float red = texture(uBackdrop, toUv(px + spread)).r;
  float blue = texture(uBackdrop, toUv(px - spread)).b;
  return vec4(red, base.g, blue, base.a);
}

// ---------------------------------------------------------------------------
// Shading
// ---------------------------------------------------------------------------

// The specular is not white: it is the backdrop colour renormalised to full
// brightness, falling back toward white as the backdrop gets dark or grey.
// This is the single strongest "reads like iOS" cue.
vec3 highlightColor(vec3 background, float brightness) {
  float lum = dot(background, kLuma);
  float maxC = max(max(background.r, background.g), background.b);
  float minC = min(min(background.r, background.g), background.b);
  float sat = (maxC > 0.0) ? (maxC - minC) / maxC : 0.0;

  vec3 tinted = vec3(brightness);
  if (lum > 0.001) {
    tinted = (background / lum) * brightness;
    vec3 grey = vec3(dot(tinted, kLuma));
    tinted = min(mix(grey, tinted, 1.3), vec3(1.0));
  }

  float influence = smoothstep(0.0, 0.6, lum) * smoothstep(0.0, 0.4, sat);
  return mix(vec3(brightness), tinted, influence);
}

// Rim light, returned as a colour plus the strength to blend it in at.
//
// It is a MIX, not an add, and that is the difference between a lit edge and a
// blown one. Adding a highlight on top of an already bright backdrop just
// clips to white and loses the outline exactly where the content behind it is
// interesting. Blending toward the highlight keeps the rim at a consistent
// brightness over anything.
//
// Rational falloff 1/(1 + k x^2) hugging the outline, a main light plus a
// weaker one from the opposite side so both sides catch, and a geometric mask
// from the rim's own quarter-circle height profile so the band cannot spread
// inward however hard the lights are driven.
//
// EVERY CONSTANT IN HERE IS TUNED. This function is ported unchanged and should
// stay that way: the numbers were arrived at by looking at the result, not
// derived, so there is nothing to re-derive if one of them is "cleaned up".
vec4 rimLight(
  vec3 normal,
  float sd,
  float rimWidth,
  vec3 background,
  float intensity,
  float ambient
) {
  if (intensity < 0.01 && ambient < 0.01) {
    return vec4(0.0);
  }
  float w = max(rimWidth, 0.5);
  float x = sd / w;
  float falloff = 1.0 / (1.0 + 0.89 * x * x);
  falloff *= 1.0 - smoothstep(w * 1.5, w * 3.0, max(-sd, 0.0));
  falloff *= 1.0 - smoothstep(0.0, w, max(sd, 0.0));
  if (falloff < 0.004) {
    return vec4(0.0);
  }

  // Full at the outline, gone by \`rimWidth\` in.
  float inset = clamp(w + sd, 0.0, w);
  float height = sqrt(max(0.0, w * w - inset * inset)) / w;
  float shape = clamp((1.0 - height) * 1.111, 0.0, 1.0);
  if (shape < 0.004) {
    return vec4(0.0);
  }

  vec2 lightDir = uLight.xy;
  float key = max(0.0, dot(normal.xy, lightDir));
  float fill = max(0.0, dot(normal.xy, -lightDir));
  float total = key + fill * 0.8;

  // Gained up and then clamped, so the lit arcs saturate to the full highlight
  // while the ambient term holds a floor right around the ring. Both halves
  // matter: without the gain the rim is uniformly half lit and reads as a
  // painted-on border rather than a curved surface catching a light, and
  // without the floor the unlit arcs vanish and the outline breaks into two
  // disconnected smears. Real glass catches something everywhere.
  float lit =
    clamp(pow(total, 1.5) * intensity * 3.0 + ambient * 0.45, 0.0, 1.0);
  return vec4(
    highlightColor(background, 1.0),
    clamp(lit * falloff * shape, 0.0, 1.0)
  );
}

// Tint as a straight blend toward a fixed grey. Deliberately NOT a multiply or
// a screen, which is what this used to do (multiplying dark tints, screening
// light ones).
//
// The give-away in the real material is that it LIFTS black content and DARKENS
// white content: a glass bar over a black background is a visible dark grey,
// never black, and the same bar over a white card is mid grey, never white. A
// multiply can only ever darken, so over a dark app it drove the surface to
// black and the bar vanished into the background. A blend toward grey does both
// at once, and its alpha is then a real "how much of the backdrop survives",
// which is the only knob that needs tuning.
vec3 applyTint(vec3 base, vec4 tint) {
  return mix(base, tint.rgb, clamp(tint.a, 0.0, 1.0));
}

vec3 applySaturation(vec3 color, float saturation) {
  return clamp(mix(vec3(dot(color, kLuma)), color, saturation), 0.0, 1.0);
}

// ---------------------------------------------------------------------------

void main() {
  // THE Y AXIS IS THE ONE REAL DIFFERENCE BETWEEN THE TWO PORTS.
  //
  // Flutter's FlutterFragCoord() puts the origin at the TOP left, and every
  // uniform above is measured in that space: uBounds.y is a top edge, shape
  // centres grow downward, and uLight.y is negative when the key light is
  // above. gl_FragCoord puts the origin at the BOTTOM left, so feeding it in
  // directly mirrors the whole scene vertically.
  //
  // Nothing about that failure is loud. The shapes still land somewhere
  // plausible (a centred pill lands exactly where it should), the rim still
  // lights an arc, and the only tell is that the light now comes from below.
  // It reads as "the lighting looks a bit off" rather than as a bug, which is
  // why it is worth one explicit line here rather than a flip smeared through
  // the host's coordinate maths.
  //
  // Flip once, here, and every line below is the Flutter shader unchanged.
  vec2 frag = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);

  // Outside the group: transparent output means "leave the backdrop alone".
  if (frag.x < uBounds.x || frag.x > uBounds.z ||
      frag.y < uBounds.y || frag.y > uBounds.w) {
    fragColor = vec4(0.0);
    return;
  }

  int count = int(uSurface.w + 0.5);
  float blend = uOptics.z;
  float aa = max(uLens.w, 0.5);

  float bodySd;
  float lensSd;
  sceneSdf(frag, count, blend, bodySd, lensSd);

  // Coverage ramp CENTRED on the outline and exactly \`aa\` (one logical pixel)
  // wide. It used to run from -aa to +aa, which is twice that, and the cost was
  // not just softness: the rim highlight lives in the outermost sliver of the
  // shape, so a coverage ramp reaching two logical pixels inward was fading the
  // rim out precisely where it is brightest. Widening rimWidth alone could
  // never fix that.
  float mask = 1.0 - smoothstep(-0.5 * aa, 0.5 * aa, bodySd);
  if (mask < 0.004) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 gradBody;
  vec2 gradLens;
  sceneGradients(frag, count, blend, gradBody, gradLens);

  float thickness = uOptics.x;
  float ior = uOptics.y;
  float strength = uSurface.y;

  vec3 normalBody = surfaceNormal(gradBody, bevelDepth(bodySd, thickness));
  vec2 displacement =
    refractionOffset(gradBody, bodySd, thickness, ior, strength);

  // Second, inner lens: the selection capsule. It refracts on its own, inside
  // the body, which is what makes it read as a thicker piece of the same glass
  // rather than a painted-on pill.
  float lensThickness = uLens.x;
  float lensStrength = uLens.y;
  vec3 normalLens = vec3(0.0, 0.0, 1.0);
  float lensMask = 0.0;
  bool hasLens = (lensSd < UNSET) && (lensThickness > 0.0) && (lensStrength > 0.0);
  if (hasLens) {
    normalLens = surfaceNormal(gradLens, bevelDepth(lensSd, lensThickness));
    displacement +=
      refractionOffset(gradLens, lensSd, lensThickness, ior, strength) *
      lensStrength;
    lensMask = 1.0 - smoothstep(-0.5 * aa, 0.5 * aa, lensSd);
  }

  // Both terms are individually bounded; where a lens rim crosses the body rim
  // they can still add. Cap the sum so the single-valued mapping survives the
  // one place two bevels overlap.
  float travel = length(displacement);
  float ceiling = thickness + lensThickness;
  if (travel > ceiling) {
    displacement *= ceiling / travel;
  }

  // The backdrop's ALPHA IS NOT A TRANSPARENCY SIGNAL and must not be read as
  // one. There used to be a guard here that faded toward a flat tint wherever
  // it dropped, on the theory that content which cannot be captured reads back
  // transparent. It does, but so does ordinary opaque dark content on some
  // backends, so the guard fired across whole surfaces and painted them a flat
  // slab of the tint colour. A caller whose backdrop genuinely cannot be
  // refracted should turn the material off instead, which is a decision it can
  // actually make correctly.
  vec4 sampled = sampleGlass(frag + displacement, displacement, uOptics.w);

  vec3 color = applyTint(sampled.rgb, uTint);

  // The lens is the same glass, just brighter: screen toward white inside it.
  if (hasLens) {
    vec3 brightened =
      vec3(1.0) - (vec3(1.0) - color) * (1.0 - clamp(uLens.z, 0.0, 1.0));
    color = mix(color, brightened, lensMask);
  }

  vec4 rim =
    rimLight(normalBody, bodySd, uSurface.z, sampled.rgb, uLight.z, uLight.w);
  color = mix(color, rim.rgb, rim.a);
  if (hasLens) {
    vec4 lensRim = rimLight(
      normalLens, lensSd, uSurface.z,
      sampled.rgb, uLight.z * 0.85, uLight.w * 0.6
    );
    color = mix(color, lensRim.rgb, lensRim.a * lensStrength);
  }

  // Ambient sheen across the whole face, not just the rim. Real glass reflects
  // a little of the room everywhere, and without that term the material
  // disappears completely over a flat dark surface: there the refraction has
  // no detail to bend and a dark tint has nothing left to darken. That is
  // exactly what happens to a control sitting on a toolbar that paints its own
  // opaque background, and it is what keeps one readable as a control anyway.
  color += highlightColor(sampled.rgb, 1.0) * (uLight.w * 0.03);

  color = applySaturation(color, uSurface.x);

  color = clamp(color, 0.0, 1.0);
  float alpha = clamp(mask, 0.0, 1.0);
  fragColor = vec4(color * alpha, alpha);
}
`;var k={r:.16470588235294117,g:.16470588235294117,b:.1803921568627451,a:.2901960784313726},E=-1.2,c={thickness:14,refractiveIndex:1.5,blend:16,chromaticAberration:0,refractStrength:1,tint:k,lightAngle:E,lightIntensity:1,ambientStrength:1,saturation:1.3,rimWidth:2.5,lensThickness:8,lensStrength:.9,lensBrightness:.13},N={navigation:{...c,thickness:16,refractiveIndex:1.5,blend:18},control:{...c,thickness:10,refractiveIndex:1.45,blend:10}};function u(a,e){if(!e)return a;let{tint:t,...r}=e;return{...a,...r,tint:t?{...a.tint,...t}:a.tint}}var m=4;function B(a){try{return a.getContext("webgl2",{alpha:!0,premultipliedAlpha:!0,antialias:!1,depth:!1,stencil:!1,preserveDrawingBuffer:!1})}catch{return null}}var g=class{constructor(e,t={}){this.gl=null;this.resources=null;this.state="unsupported";this.shapesValue=[];this.textureWidth=0;this.textureHeight=0;this.handleContextLost=e=>{e.preventDefault(),this.state!=="disposed"&&(this.resources=null,this.textureWidth=0,this.textureHeight=0,this.state="lost",this.onContextLost?.())};this.handleContextRestored=()=>{let e=this.gl;!e||this.state==="disposed"||this.buildResources(e)&&(this.state="ready",this.onContextRestored?.())};this.canvas=e,this.settingsValue=u(c,t.settings),this.compositeMode=t.composite??"over",this.autoResize=t.autoResize??!0,this.devicePixelRatioOverride=t.devicePixelRatio,this.onError=t.onError,this.onContextLost=t.onContextLost,this.onContextRestored=t.onContextRestored,t.shapes&&this.setShapes(t.shapes),e.addEventListener("webglcontextlost",this.handleContextLost,!1),e.addEventListener("webglcontextrestored",this.handleContextRestored,!1);let r=B(e);if(!r){this.fail(new Error("glasswork: this browser has no usable WebGL2 context"));return}this.gl=r,this.buildResources(r)&&(this.state="ready")}static isSupported(){if(typeof document>"u")return!1;let e=document.createElement("canvas"),t=B(e);return t?(t.getExtension("WEBGL_lose_context")?.loseContext(),!0):!1}get status(){return this.state}get settings(){return this.settingsValue}get shapes(){return this.shapesValue}setShapes(e){let t=[],r=[];for(let i of e)!(i.width>0)||!(i.height>0)||(i.role==="lens"?r:t).push(i);return this.shapesValue=t.concat(r).slice(0,4),this}setSettings(e){return this.settingsValue=u(this.settingsValue,e),this}render(e){let t=this.gl,r=this.resources;if(!t||!r||this.state!=="ready")return!1;if(t.isContextLost())return this.markLost(),!1;let i=P(e);if(i.width<=0||i.height<=0)return!1;this.syncDrawingBufferSize();let n=this.canvas.width,s=this.canvas.height;return n<=0||s<=0?!1:(t.viewport(0,0,n,s),t.bindVertexArray(r.vao),this.uploadBackdrop(t,r.texture,e,i),t.clearColor(0,0,0,0),t.clear(t.COLOR_BUFFER_BIT),this.compositeMode==="over"&&(t.disable(t.BLEND),t.useProgram(r.blit.program),t.uniform2f(r.blit.uniforms.uSize,n,s),t.uniform1i(r.blit.uniforms.uBackdrop,0),t.drawArrays(t.TRIANGLES,0,3)),this.shapesValue.length>0&&(t.enable(t.BLEND),t.blendFunc(t.ONE,t.ONE_MINUS_SRC_ALPHA),t.useProgram(r.glass.program),this.packUniforms(t,r.glass,n,s),t.drawArrays(t.TRIANGLES,0,3)),t.bindVertexArray(null),!0)}dispose(){if(this.state==="disposed")return;this.canvas.removeEventListener("webglcontextlost",this.handleContextLost,!1),this.canvas.removeEventListener("webglcontextrestored",this.handleContextRestored,!1);let e=this.gl;e&&!e.isContextLost()&&(this.releaseResources(e),e.getExtension("WEBGL_lose_context")?.loseContext()),this.resources=null,this.gl=null,this.state="disposed"}markLost(){this.state==="ready"&&(this.resources=null,this.textureWidth=0,this.textureHeight=0,this.state="lost",this.onContextLost?.())}fail(e){this.state="unsupported",this.onError?this.onError(e):typeof console<"u"&&console.error(e)}buildResources(e){let t=null,r=null,i=null;try{t=C(e),r=y(e,t,p,"glass",G),i=y(e,t,R,"blit",A);let n=e.createVertexArray();if(!n)throw new Error("glasswork: the driver refused to create a vertex array");let s=_(e);return e.pixelStorei(e.UNPACK_FLIP_Y_WEBGL,0),e.pixelStorei(e.UNPACK_PREMULTIPLY_ALPHA_WEBGL,0),this.resources={vertexShader:t,glass:r,blit:i,vao:n,texture:s},this.textureWidth=0,this.textureHeight=0,!0}catch(n){return r&&e.deleteProgram(r.program),i&&e.deleteProgram(i.program),t&&e.deleteShader(t),this.fail(n instanceof Error?n:new Error(String(n))),!1}}releaseResources(e){let t=this.resources;t&&(e.deleteProgram(t.glass.program),e.deleteProgram(t.blit.program),e.deleteShader(t.vertexShader),e.deleteVertexArray(t.vao),e.deleteTexture(t.texture))}get devicePixelRatio(){return this.devicePixelRatioOverride!==void 0?this.devicePixelRatioOverride:typeof window>"u"?1:window.devicePixelRatio||1}syncDrawingBufferSize(){if(!this.autoResize)return;let e=this.canvas.clientWidth,t=this.canvas.clientHeight;if(e<=0||t<=0)return;let r=this.devicePixelRatio,i=Math.max(1,Math.round(e*r)),n=Math.max(1,Math.round(t*r));this.canvas.width!==i&&(this.canvas.width=i),this.canvas.height!==n&&(this.canvas.height=n)}uploadBackdrop(e,t,r,i){e.activeTexture(e.TEXTURE0),e.bindTexture(e.TEXTURE_2D,t),i.width!==this.textureWidth||i.height!==this.textureHeight?(e.texImage2D(e.TEXTURE_2D,0,e.RGBA,e.RGBA,e.UNSIGNED_BYTE,r),this.textureWidth=i.width,this.textureHeight=i.height):e.texSubImage2D(e.TEXTURE_2D,0,0,0,e.RGBA,e.UNSIGNED_BYTE,r)}packUniforms(e,t,r,i){let n=t.uniforms,s=this.settingsValue,o=this.devicePixelRatio,d=this.shapesValue;e.uniform2f(n.uSize,r,i);let b=Number.POSITIVE_INFINITY,v=Number.POSITIVE_INFINITY,x=Number.NEGATIVE_INFINITY,w=Number.NEGATIVE_INFINITY;for(let h of d)b=Math.min(b,h.x),v=Math.min(v,h.y),x=Math.max(x,h.x+h.width),w=Math.max(w,h.y+h.height);let f=2;e.uniform4f(n.uBounds,(b-f)*o,(v-f)*o,(x+f)*o,(w+f)*o),e.uniform4f(n.uTint,s.tint.r,s.tint.g,s.tint.b,s.tint.a),e.uniform4f(n.uOptics,s.thickness*o,s.refractiveIndex,s.blend*o,s.chromaticAberration),e.uniform4f(n.uLight,Math.cos(s.lightAngle),Math.sin(s.lightAngle),s.lightIntensity,s.ambientStrength),e.uniform4f(n.uSurface,s.saturation,s.refractStrength,s.rimWidth*o,d.length),e.uniform4f(n.uLens,s.lensThickness*o,s.lensStrength,s.lensBrightness,o);for(let h=0;h<4;h+=1){let l=h<d.length?d[h]:void 0,T=n[`uShape${h}`],L=n[`uMeta${h}`];if(!l){e.uniform4f(T,0,0,0,0),e.uniform2f(L,0,0);continue}let M=Math.max(0,Math.min(l.radius,Math.min(l.width,l.height)/2));e.uniform4f(T,(l.x+l.width/2)*o,(l.y+l.height/2)*o,l.width*o,l.height*o),e.uniform2f(L,M*o,l.role==="lens"?1:0)}e.uniform1i(n.uBackdrop,0)}};return H(V);})();
