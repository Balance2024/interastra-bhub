import * as T from 'three'
import {noiseShader} from './sky.ts'

// This is the same exterior mesh as the simulator with its small fittings
// simplified offline. See tools/run/meridian.mjs for the mesh packing.
async function hullMesh(){
  const data=await fetch(new URL('./meridian.bin.gz',import.meta.url))
  if(!data.ok||!data.body)throw Error('Could not load Meridian')
  const packed=await data.arrayBuffer()
  const bytes=new DataView(packed).getUint16(0)===0x1f8b
    ?await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    :packed
  const count=new Uint32Array(bytes,0,1)[0]
  const g=new T.BufferGeometry()
  const pos=new Float32Array(new Int16Array(bytes,4,count*3))
  for(let i=0;i<pos.length;i++)pos[i]/=1700
  g.setAttribute('position',new T.BufferAttribute(pos,3))
  g.setAttribute('normal',new T.BufferAttribute(new Int8Array(bytes,4+6*count,count*3),3,true))
  g.setAttribute('skin',new T.BufferAttribute(new Uint8Array(bytes,4+9*count,count*4),4,true))
  g.setAttribute('exposure',new T.BufferAttribute(new Uint8Array(bytes,4+13*count,count),1,true))
  g.setIndex(new T.BufferAttribute(new Uint16Array(bytes,4+14*count),1))
  return g
}

export async function craft(grain:T.Texture){
  const group=new T.Group()
  const uniforms={grain:{value:grain},thrust:{value:0},clock:{value:0},shadow:{value:0},impact:{value:0}}
  const hull=new T.Mesh(await hullMesh(),new T.ShaderMaterial({
    uniforms,
    vertexShader:`
      attribute vec4 skin;
      attribute float exposure;
      varying vec4 paint;
      varying vec3 p,n,v;
      varying float ao;
      void main(){
        p=position;n=mat3(modelMatrix)*normal;
        v=cameraPosition-(modelMatrix*vec4(p,1.)).xyz;
        paint=skin;ao=exposure;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:noiseShader+`
      varying vec4 paint;
      varying vec3 p,n,v;
      varying float ao;
      uniform float shadow,thrust,impact;
      void main(){
        vec3 N=normalize(n),V=normalize(v),L=normalize(vec3(-.79,.5,-.58));
        vec3 H=normalize(V+L);
        float metal=paint.a;
        float rim=pow(1.-abs(dot(N,V)),3.);
        float d=dot(N,L);
        float cavity=.36+.64*ao;
        float spec=pow(max(dot(N,H),0.),32.);
        vec3 key=vec3(1.,.748,.48)*(1.-shadow*.89);
        vec3 light=key*(1.37*max(0.,d)+.13)+vec3(.25,.385,.56)*(.82+.28*N.y);
        vec3 col=light*paint.rgb*cavity;
        vec3 reflectDir=reflect(-V,N);
        float glint=exp(-abs(reflectDir.y-.14)*4.);
        col+=cavity*(.16+metal*.59)*glint*mix(vec3(.38,.7,1.),key,.5-.5*N.x);
        col+=key*spec*(.42+metal);
        col+=rim*(max(0.,d)+.12)*vec3(.91,.72,.57);
        col+=vec3(.22,.4,.64)*max(0.,N.x)*rim;
        vec2 uv=p.xz+p.y*vec2(.37,.79);
        col*=.87+.14*noise(uv*8.)+.12*noise(uv*54.);
        if(paint.a>.95)col=paint.rgb*1.46;
        float engine=length(vec3(abs(p.x)-5.22,p.y,p.z-17.6));
        col+=vec3(.17,.48,1.)*exp(-engine*.43)*(.8+1.47*thrust);
        gl_FragColor=vec4(col+vec3(1.,.57,.2)*impact,1.);
      }`
  }))
  group.add(hull)
  // Camera-facing plasma ribbons integrate the engine jet down its centre
  // line. Separate flares retain a hot core when seen directly from aft.
  for(const side of [-1,1]){
    const jet=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
      uniforms,transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
      vertexShader:`
        uniform float thrust;varying vec2 st;
        void main(){
          st=vec2(uv.x*2.-1.,uv.y);
          vec3 dir=normalize(mat3(modelViewMatrix)*vec3(0.,0.,1.));
          vec3 base=(modelViewMatrix*vec4(0.,0.,0.,1.)).xyz;
          vec3 tangent=normalize(cross(base,dir));
          vec3 p=base+dir*uv.y*(29.+thrust*12.)+tangent*st.x*4.6;
          gl_Position=projectionMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        varying vec2 st;
        uniform float clock,thrust;
        void main(){
          float t=st.y,r=abs(st.x+.013*sin(36.*t-14.*clock)*t);
          float plume=exp(-r*r*(11.+46.*t));
          float core=exp(-r*r*(24.+127.*t));
          float wave=.91+.09*cos(40.*t-19.*clock);
          float fade=(1.-smoothstep(.01,1.,t))*exp(-t*2.1);
          vec3 hot=mix(vec3(.74,.9,1.),vec3(.09,.46,1.),smoothstep(.0,.28,t));
          hot+=thrust*vec3(.02,.34,.14);
          gl_FragColor=vec4((plume*.84+core*1.23)*hot*fade*wave,1.);
        }`
    }))
    jet.position.set(5.22*side,0,17.45)
    jet.frustumCulled=false
    jet.renderOrder=7
    const flare=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
      uniforms,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
      vertexShader:`
        varying vec2 st;
        void main(){
          st=uv*2.-1.;
          vec4 base=modelViewMatrix*vec4(0.,0.,0.,1.);
          base.xy+=st*vec2(13.,8.);
          gl_Position=projectionMatrix*base;
        }`,
      fragmentShader:`
        varying vec2 st; uniform float thrust;
        void main(){
          vec2 p=st*vec2(13.,8.);
          float d=length(p);
          float halo=.86*exp(-d*.51)+.34*exp(-abs(p.y)*7.)*exp(-abs(p.x)*.23);
          vec3 core=vec3(.96,1.,1.)*(1.-smoothstep(1.1,1.7,d));
          gl_FragColor=vec4(core+mix(vec3(.25,.58,1.),vec3(.25,.89,1.),thrust)*halo*(1.17+.63*thrust),1.);
        }`
    }))
    flare.position.set(5.22*side,0,18.2)
    flare.renderOrder=8
    group.add(jet,flare)
  }
  return {group,uniforms,hull}
}
