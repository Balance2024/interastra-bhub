// Air and surface shaders use this same cross-section. The train of
// impacts stretches the early front along the trajectory. The longer
// wavelengths survive as the front spreads over the curved atmosphere.
export const pressure=`
float bandWidth(float radius){return 4.8+.032*radius;}
float pulse(vec4 front,vec3 along,vec3 radial){
  float a=dot(radial,along);
  float b=dot(radial,cross(along,front.xyz/6371.));
  float oval=a*a-b*b;
  float lobes=oval*oval-4.*a*a*b*b;
  float distance=front.w;
  float early=1.-smoothstep(42.,435.,distance);
  float leading=(.102*early+.013)*oval+(.081*early+.009)*a;
  float roll=.008*lobes+.013*a*b*oval-.006*lobes*b;
  return distance*(1.+(leading+roll)*smoothstep(30.,116.,distance));
}
`
