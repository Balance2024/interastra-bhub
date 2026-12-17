// Orthographic, Sun-facing projection in kilometres. Coverage and the
// depth of the nearest sunward face are filtered together. The apparent
// solar radius is about 4.65 milliradians at Earth's orbit.
export const extent=192
export const solarDisk=`
uniform sampler2D silhouettes;
float occultation(vec3 offset){
  if(max(abs(offset.x),abs(offset.y))>28.||offset.z>=18.)return 0.;
  vec2 uv=.5+offset.xy/${extent}.;
  float radius=max(.34,-offset.z*.00465);
  float mip=log2(max(1.,radius*.67*float(textureSize(silhouettes,0).x)/${extent}.));
  float edge=radius*.77/${extent}.;
  vec2 s=textureLod(silhouettes,uv,mip).rg*.16;
  vec2 x=vec2(edge,0.),y=vec2(0.,edge);
  vec2 u=.7071*(x+y),v=.7071*(x-y);
  s+=.105*(textureLod(silhouettes,uv+x,mip).rg+textureLod(silhouettes,uv-x,mip).rg
         +textureLod(silhouettes,uv+y,mip).rg+textureLod(silhouettes,uv-y,mip).rg
         +textureLod(silhouettes,uv+u,mip).rg+textureLod(silhouettes,uv-u,mip).rg
         +textureLod(silhouettes,uv+v,mip).rg+textureLod(silhouettes,uv-v,mip).rg);
  float separation=${extent}.*(s.g/max(.001,s.r)-.5)-offset.z;
  return s.r*smoothstep(-.26,1.1,separation);
}
`
