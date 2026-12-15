// The patchwork of village fields, shared by the terrain (the ground colour) and the ground cover
// (the crop standing on it), so the two always agree. Needs `uniform sampler2D tNoise` declared.
export const FIELD_GLSL = /* glsl */ `
float fieldHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// Plot under a point: rgb = crop colour (linear), a = crop height (0 = bare earth).
// edge = distance in metres to the plot's border, where the earth bunds and channels run.
vec4 fieldPlot(vec2 xz, out float edge, out float rowsAcross) {
  vec2 p = mat2(0.88, -0.47, 0.47, 0.88) * xz;
  p += (texture2D(tNoise, xz / 230.0).ra - 0.5) * 26.0;
  vec2 sz = vec2(23.0, 14.0);
  vec2 q = p / sz;
  // terraces: every other row shifted, so the bunds don't line up in a grid
  q.x += 0.5 * mod(floor(q.y), 2.0) + 0.21 * fieldHash(vec2(floor(q.y), 4.0));
  vec2 id = floor(q);
  vec2 f = fract(q);
  edge = min(min(f.x, 1.0 - f.x) * sz.x, min(f.y, 1.0 - f.y) * sz.y);
  rowsAcross = f.y * sz.y;
  float r = fieldHash(id);
  vec3 c; float h;
  if (r < 0.30)      { c = vec3(0.35, 0.49, 0.21); h = 0.85; }  // young barley, deep green
  else if (r < 0.60) { c = vec3(0.50, 0.59, 0.26); h = 1.0; }   // barley, fresh green
  else if (r < 0.80) { c = vec3(0.76, 0.67, 0.33); h = 1.1; }   // ripening barley, gold
  else if (r < 0.90) { c = vec3(0.40, 0.55, 0.26); h = 0.55; }  // peas and alfalfa, short
  else               { c = vec3(0.60, 0.52, 0.40); h = 0.0; }   // fallow, ploughed earth
  c *= 0.9 + 0.2 * fieldHash(id + 7.1);
  return vec4(pow(c, vec3(2.2)), h);
}
`;
