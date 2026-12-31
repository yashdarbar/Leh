import * as THREE from 'three';
import { LIGHT_DIR, SUN_POS, atTimes, inGrey, numAtTimes } from './daytime';
import { noiseTexture } from './noisetex';

// What every material shares about the light, put into three.js's own shaders:
//   - the mountains' shade: the sun (or moon) reaches a point only if it stands above the shadow the ridges throw
//     over it (sunshade.ts). Land, houses, trees, the jeep and the water all go into the shade together.
//   - the clouds' shadows, sliding over all of it.
//   - the air: height fog that turns the ranges blue with distance and glows toward the sun.
//   - a car's four lamps, worked out from the one real light there is (Ride.headlight); and the red light of its tail lamps.
// These uniforms have to be the same objects in every material. three.js clones a material's uniforms, so these
// clone to themselves.
const share = <T extends { clone(): unknown }>(o: T): T => { (o as { clone(): unknown }).clone = () => o; return o; };

/** the haze: at the horizon, and what the far valleys sink into */
export const HAZE = new THREE.Color(0xb4cbe6);
const airBlue = share(new THREE.Color(0x6f92c9).multiplyScalar(0.95)); // the blue the far ranges take on
const airSun = share(new THREE.Color(0xffe2bc).multiplyScalar(1.25)); // the haze looking toward the sun
const sunSky = share(new THREE.Vector4(0, 1, 0, 0.55)); // toward the sun, and how strongly the haze glows there
const lightDir = share(new THREE.Vector3(0, 1, 0));
/** the burst of a firework, or several at once (fireworks.ts): where it is (w: 0 when there is none), and its light */
export const flashAt = share(new THREE.Vector4()), flash = share(new THREE.Color(0, 0, 0));
/** a car's lamps (ride.ts): the way to its left, and how far each headlamp is from the middle (w: 0 when a single lamp is lit);
 *  and for its fog lamps, how far each is from the middle, how far below the headlamps, and how far ahead of them */
export const lampSide = share(new THREE.Vector4(1, 0, 0, 0)), fogLamp = share(new THREE.Vector3());
/** the tail and brake lights' red light on what is behind (stoplamp.ts): the middle between the two (w: how strong, 0 when out), from
 *  there to the left one, and which way is ahead */
export const tailAt = share(new THREE.Vector4()), tailOut = share(new THREE.Vector3()), tailWay = share(new THREE.Vector3(0, 0, 1));
/** the camp's fire (campfire.ts): the middle of its flames (w: how strong, 0 when there is none) */
export const fireAt = share(new THREE.Vector4());
const cloudMove = share(new THREE.Vector4()); // how far the clouds' shadows have drifted (x, z), how grey the day is, more cloud or less
/** the shade maps' places in the world: x0, z0, 1/width, 1/depth */
export const boxNear = share(new THREE.Vector4(0, 0, 1, 1)), boxFar = share(new THREE.Vector4(0, 0, 1, 1));
/** the shade maps themselves (the map, the far ranges); filled in by SunShade before anything is drawn */
export const shadeTex: THREE.Texture[] = [share(new THREE.Texture()), share(new THREE.Texture())];
export const shareTexture = (i: number, t: THREE.Texture) => { shadeTex[i] = share(t); };

atTimes(airBlue, [0x7f93c4, 0.72], [0x6470ac, 0.42], [0x3a4a80, 0.28], [0x1b2645, 0.4]);
atTimes(airSun, [0xffc27c, 1.3], [0xff8c44, 1.0], [0xc86848, 0.34], [0x2a3866, 0.6]);
numAtTimes([0.55, 0.75, 0.95, 0.8, 0.3], (v) => { sunSky.w = v; }, 0.3);
inGrey(airBlue, 0x9aa8bc, 0.72);
inGrey(airSun, 0xd6d8dc, 0.7);

const uniforms = {
  uAirBlue: { value: airBlue },
  uAirSun: { value: airSun },
  uSunSky: { value: sunSky },
  uLightDir: { value: lightDir },
  uShadeA: { value: boxNear },
  uShadeB: { value: boxFar },
  tShade: { value: shadeTex },
  uCloudMove: { value: cloudMove },
  uFlashAt: { value: flashAt },
  uFlash: { value: flash },
  uLampSide: { value: lampSide },
  uFogLamp: { value: fogLamp },
  uTailAt: { value: tailAt },
  uTailOut: { value: tailOut },
  uTailWay: { value: tailWay },
  uFireAt: { value: fireAt },
  tCloud: { value: share(noiseTexture()) },
};
Object.assign(THREE.UniformsLib.fog, uniforms);
for (const lib of Object.values(THREE.ShaderLib)) if (lib.uniforms.fogColor) Object.assign(lib.uniforms, uniforms);

/** the clouds' shadows drift on; call once a frame, with the day's weather (weather.ts) */
export const driftClouds = (t: number, w: { grey: number; cloud: number; from: readonly [number, number] }) => { cloudMove.set(t * 7 + w.from[0] * 2600, t * 2.5 + w.from[1] * 2600, w.grey, w.cloud); };

/** call after setTime */
export function syncLight() {
  lightDir.copy(LIGHT_DIR);
  sunSky.x = SUN_POS.x; sunSky.y = Math.max(SUN_POS.y, 0.0); sunSky.z = SUN_POS.z;
}

// --- aerial perspective, for every material that uses fog ------------------------------------------
// Exponential height fog integrated along the view ray: thick in the valleys, thin over the passes, so
// summits stay crisp against the sky while the valley floors far off sink into blue. Toward the sun the
// haze warms. fogDensity is used as a plain (not squared) density.
const FOG_FALL = 1 / 95; // per unit of height (a unit is 12 m of real altitude)
/** how much of the sun reaches a point; needs the shade and cloud uniforms below */
export const SUN_GLSL = /* glsl */ `
  // how much of the sun gets past the ridges to a point: 0 in their shadow, 1 in the open
  float ridgeSun(vec3 p) {
    vec2 a = (p.xz - uShadeA.xy) * uShadeA.zw;
    vec2 t = all(greaterThan(a, vec2(0.0))) && all(lessThan(a, vec2(1.0)))
      ? textureLod(tShade[0], a, 0.0).rg
      : textureLod(tShade[1], (p.xz - uShadeB.xy) * uShadeB.zw, 0.0).rg;
    return smoothstep(-t.g, t.g, p.y - t.r);
  }
  // and how much of it the clouds let by
  float cloudSun(vec3 p) {
    vec2 uv = (p.xz + uCloudMove.xy) / 2600.0;
    float c = textureLod(tCloud, uv, 0.0).a * 0.8 + textureLod(tCloud, uv * 2.3 + 0.31, 0.0).r * 0.2;
    float sun = 1.0 - 0.5 * smoothstep(0.55, 0.64, c + uCloudMove.w) * smoothstep(0.1, 0.45, uLightDir.y);
    // under a grey sky little of it is left, but for a hole here and there that lets a patch of it through
    return mix(sun, mix(0.75, 0.1, smoothstep(0.32, 0.41, c)), uCloudMove.z);
  }
`;
THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vFogView;
#endif`;
THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogView = mvPosition.xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor, uAirBlue, uAirSun, uLightDir, uFlash, uTailOut, uTailWay;
  uniform vec4 uSunSky, uShadeA, uShadeB, uFlashAt, uTailAt, uFireAt;
  uniform highp sampler2D tShade[2];
  uniform sampler2D tCloud;
  uniform vec4 uCloudMove;
  varying vec3 vFogView;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
${SUN_GLSL}  vec3 fogWorld() { return cameraPosition + (vec4(vFogView, 0.0) * viewMatrix).xyz; }
#endif`;
THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  {
    float fd = length(vFogView);
    vec3 fdir = (vec4(vFogView / max(fd, 1e-3), 0.0) * viewMatrix).xyz;
    #ifdef FOG_EXP2
      float k = ${FOG_FALL.toFixed(6)};
      float dy = fdir.y * fd;
      float hf = exp(-k * max(cameraPosition.y, 0.0)) * (abs(k * dy) > 1e-3 ? (1.0 - exp(-k * dy)) / (k * dy) : 1.0);
      float fogFactor = 1.0 - exp(-fogDensity * fd * hf);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, fd);
    #endif
    float fsun = max(dot(fdir, uSunSky.xyz), 0.0);
    float fglow = uSunSky.w * (0.75 * pow(fsun, 6.0) + 0.25 * fsun * fsun);
    #ifdef FOG_EXP2
      // aerial perspective first: thin dry air scatters blue, so the ranges go blue-grey with distance well
      // before they go pale (every far shot of the route: Pangong's far shore, the Stok range from Leh)
      float blueF = 1.0 - exp(-fogDensity * 2.6 * fd * hf);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(uAirBlue, uAirSun * 0.6, fglow * 0.7), blueF * 0.62);
    #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, uAirSun, fglow), fogFactor * 0.85);
  }
#endif`;

// the ridges' shade dims the sun (or moon) only, never the jeep's headlamps
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  `getDirectionalLightInfo( directionalLight, directLight );
		#ifdef USE_FOG
		directLight.color *= ridgeSun( fogWorld() ) * cloudSun( fogWorld() );
		#endif`);
// and a firework lights up all there is round it: a lamp of our own, as each of three.js's makes every picture slower to draw,
// whether it is lit or not
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace('IncidentLight directLight;', `IncidentLight directLight;
#if defined( USE_FOG ) && defined( RE_Direct )
// (one question for the both of them: nearly always there is neither)
if ( uFlashAt.w + uFireAt.w > 0.0 ) {
	if ( uFlashAt.w > 0.0 ) {
		vec3 toFlash = uFlashAt.xyz - fogWorld();
		float flashFar = dot( toFlash, toFlash );
		directLight.direction = normalize( ( viewMatrix * vec4( toFlash, 0.0 ) ).xyz );
		directLight.color = uFlash * ( 9000.0 / ( flashFar + 900.0 ) );
		directLight.visible = true;
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	// the camp's fire: warm near it, and gone a dozen metres off. It throws no shadows
	if ( uFireAt.w > 0.0 ) {
		vec3 toFire = uFireAt.xyz - fogWorld();
		float fireFar = dot( toFire, toFire ), fireK = 1.0 - fireFar / 170.0;
		if ( fireK > 0.0 ) {
			directLight.direction = normalize( ( viewMatrix * vec4( toFire, 0.0 ) ).xyz );
			directLight.color = vec3( 1.0, 0.46, 0.15 ) * ( uFireAt.w * fireK * fireK / ( fireFar + 0.35 ) );
			directLight.visible = true;
			RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		}
	}
}
// the red of the tail lamps, a few metres behind them: each from its own place, added up to one light from one side
if ( uTailAt.w > 0.0 ) {
	vec3 toTail = uTailAt.xyz - fogWorld();
	float tailFar = 1.0 - dot( toTail, toTail ) / 150.0;
	if ( tailFar > 0.0 ) {
		vec3 toL = toTail + uTailOut, toR = toTail - uTailOut;
		float l2 = dot( toL, toL ), r2 = dot( toR, toR );
		// (little of it goes down to the ground right under the bumper)
		vec3 red = toL * smoothstep( - 0.05, 2.2, dot( toL, uTailWay ) ) / ( sqrt( l2 ) * ( l2 + 0.05 ) ) + toR * smoothstep( - 0.05, 2.2, dot( toR, uTailWay ) ) / ( sqrt( r2 ) * ( r2 + 0.05 ) );
		float redness = length( red );
		if ( redness > 1e-5 ) {
			directLight.direction = ( viewMatrix * vec4( red / redness, 0.0 ) ).xyz;
			directLight.color = vec3( 1.0, 0.02, 0.01 ) * uTailAt.w * redness * tailFar * tailFar;
			directLight.visible = true;
			RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		}
	}
}
#endif`);

// --- a car's four lamps ------------------------------------------------------------------------------
// Two headlamps and two fog lamps, each lighting the ground from its own place, for the price of little more than one: the one
// real light stands in the middle between the headlamps, and here it is taken apart. What the four of them bring to a point is
// added up to one light from one side, which is the same thing on a dull surface. A single lamp (the motorcycle's, the lantern,
// the head torch) stays as three.js does it.
//   A headlamp: a long pool of its own, straight ahead and a little outward, cut off above, and round it a faint wide cone.
//   A fog lamp: wide and flat, only on the ground close by.
THREE.ShaderChunk.lights_pars_begin += /* glsl */ `
#if NUM_SPOT_LIGHTS > 0
  uniform vec4 uLampSide;
  uniform vec3 uFogLamp;
  void getLampsInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light ) {
    light.color = vec3( 0.0 );
    light.direction = vec3( 0.0, 0.0, 1.0 );
    light.visible = false;
    // the point as the lamps see it: to their left, up, ahead
    vec3 S = ( viewMatrix * vec4( uLampSide.xyz, 0.0 ) ).xyz, F = - spotLight.direction, U = cross( F, S );
    vec3 v = geometryPosition - spotLight.position, q = vec3( dot( v, S ), dot( v, U ), dot( v, F ) );
    if ( q.z < 0.15 || q.z > spotLight.distance || spotLight.color == vec3( 0.0 ) ) return;
    // (in each pair: the left one, the right one)
    vec2 x = q.x - vec2( uLampSide.w, - uLampSide.w ), far2 = x * x + q.y * q.y + q.z * q.z;
    vec2 a = ( x / q.z - vec2( LAMP_OUT, - LAMP_OUT ) ) / LAMP_WIDE;
    float b = q.y / q.z; b /= b > 0.0 ? LAMP_UP : LAMP_LOW;
    vec2 head = LAMP_POOL * exp( - a * a - b * b ) + LAMP_SPILL * smoothstep( vec2( spotLight.coneCos ), vec2( spotLight.penumbraCos ), q.z * inversesqrt( far2 ) );
    head /= far2 + 0.5;
    // (near the end of their reach they fade out, as three.js has it)
    float end = q.z / spotLight.distance; end = max( 1.0 - end * end * end * end, 0.0 );
    head *= smoothstep( 0.15, 0.6, q.z ) * end * end;
    vec2 fx = q.x - vec2( uFogLamp.x, - uFogLamp.x ); float fy = q.y + uFogLamp.y, fz = max( q.z - uFogLamp.z, 0.01 );
    vec2 ffar2 = fx * fx + fy * fy + fz * fz, fa = ( fx / fz - vec2( FOG_OUT, - FOG_OUT ) ) / FOG_WIDE;
    vec2 low = FOG_POOL * exp( - fa * fa ) * ( 1.0 - smoothstep( - 0.1, 0.02, fy / fz ) ) * smoothstep( 0.15, 0.6, fz ) / ( ffar2 + 0.5 );
    // toward the light, from each: added up, as strong as they are
    vec2 h1 = head * inversesqrt( far2 ), f1 = low * inversesqrt( ffar2 );
    vec3 sum = - vec3( dot( h1, x ) + dot( f1, fx ), ( h1.x + h1.y ) * q.y + ( f1.x + f1.y ) * fy, ( h1.x + h1.y ) * q.z + ( f1.x + f1.y ) * fz );
    float k = length( sum );
    if ( k < 1e-7 ) return;
    light.direction = ( S * sum.x + U * sum.y + F * sum.z ) / k;
    light.color = spotLight.color * k;
    light.visible = true;
  }
#endif`
  .replace(/LAMP_OUT/g, '0.1').replace(/LAMP_WIDE/g, '0.155').replace(/LAMP_UP/g, '0.1').replace(/LAMP_LOW/g, '0.38').replace(/LAMP_POOL/g, '0.6').replace(/LAMP_SPILL/g, '0.24')
  .replace(/FOG_OUT/g, '0.25').replace(/FOG_WIDE/g, '0.75').replace(/FOG_POOL/g, '0.12');
// (and where none of its light falls, which is everywhere by day, the rest of the work for it is left out)
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
  /getSpotLightInfo\( spotLight, geometryPosition, directLight \);([\s\S]*?)RE_Direct\(/,
  'if ( uLampSide.w > 0.0 ) getLampsInfo( spotLight, geometryPosition, directLight ); else getSpotLightInfo( spotLight, geometryPosition, directLight );$1if ( directLight.visible ) RE_Direct(');
