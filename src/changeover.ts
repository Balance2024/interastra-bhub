import * as T from 'three'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'

/**
 * A short dissolve between the two live views. Render both only for the
 * duration of the change. Reversing at any point preserves the blend amount.
 * No pixel data leaves WebGL, and the active eye is always rendered last.
 */
export function changeover(renderer:T.WebGLRenderer,heavySky=()=>false){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const layered=renderer.extensions.has('EXT_color_buffer_float')
  let layer:T.WebGLRenderTarget|undefined,cross:T.WebGLRenderTarget|undefined,copy:T.FramebufferTexture|undefined
  const params={frame:{value:null as T.Texture|null},second:{value:null as T.Texture|null},pair:{value:false},mixIn:{value:1},exposure:{value:1}}
  const dissolve=new FullScreenQuad(new T.ShaderMaterial({
    uniforms:params,depthTest:false,depthWrite:false,premultipliedAlpha:true,toneMapped:false,transparent:true,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`varying vec2 v;
    uniform sampler2D frame;
    uniform sampler2D second;
    uniform bool pair;
    uniform float mixIn;
    uniform float exposure;
    void main(){
      vec3 rgb=texture2D(frame,v).rgb;
      if(pair)gl_FragColor=vec4(mix(rgb,texture2D(second,v).rgb,mixIn)*exposure,1.);
      else gl_FragColor=vec4(rgb*(1.-mixIn)*exposure,1.-mixIn*exposure);
    }`
  }))
  let amount=0,last=0,busy=false,span=415,volume=false
  function invalidate(){
    layer?.dispose();copy?.dispose();cross?.dispose()
    layer=undefined;copy=undefined;cross=undefined
    params.frame.value=null;params.second.value=null;params.pair.value=false
  }
  function begin(current:boolean,boarding:boolean){
    if(reduced.matches)return
    if(!busy){
      volume=heavySky()
      amount=current?1:0
      span=boarding?682:415
      last=performance.now()
      busy=true
    }
  }
  function draw(inside:boolean,paint:(seat:boolean,target?:T.WebGLRenderTarget)=>void){
    if(!busy){paint(inside);return}
    const now=performance.now(),increment=(now-last)/span
    last=now
    amount=T.MathUtils.clamp(amount+(inside?1:-1)*increment,0,1)
    if((inside?amount===1:amount===0)||reduced.matches){
      busy=false;paint(inside);return
    }
    const f=T.MathUtils.smootherstep(inside?amount:1-amount,0,1)
    // Each settled view runs at display resolution. During the overlap
    // use a smaller exposure for the fainter image, particularly over 3D
    // clouds. Preserve the dominant frame through 1440p. Beyond 4.2 MP,
    // share one intermediate HDR buffer at a common size for both live
    // exposures. This keeps the overlap inside the normal frame budget.
    // Render the requested view last so the raycaster keeps the right eye.
    const canvas=renderer.domElement
    if(!layered){
      // On a basic WebGL2 implementation the ship shader tone-maps only
      // on the default framebuffer. Blend the two finished LDR images.
      if(!copy||copy.image.width!==canvas.width||copy.image.height!==canvas.height){
        invalidate()
        params.frame.value=copy=new T.FramebufferTexture(canvas.width,canvas.height)
        copy.format=T.RGBFormat
        copy.internalFormat='RGB8'
      }
      paint(!inside)
      renderer.copyFramebufferToTexture(copy)
      paint(inside)
      params.mixIn.value=f
      params.exposure.value=1-1.28*f*(1-f)
      dissolve.render(renderer)
      return
    }
    const pixels=canvas.width*canvas.height,pair=pixels>4200000
    // The secondary image contributes at most half strength. Over dense
    // clouds cap it at about 854 × 480 until the shared-buffer regime.
    const budget=volume?(pair?1850000:409600):(pair?2960000:1392640)
    const scale=Math.min(1,Math.sqrt(budget/pixels))
    const width=Math.max(1,Math.round(canvas.width*scale)),height=Math.max(1,Math.round(canvas.height*scale))
    if(!layer||layer.width!==width||layer.height!==height||!!cross!==pair){
      invalidate()
      layer=new T.WebGLRenderTarget(width,height)
      params.frame.value=layer.texture
      if(pair){
        cross=new T.WebGLRenderTarget(width,height)
        params.second.value=cross.texture;params.pair.value=true
      }
    }
    if(cross){
      paint(!inside,layer)
      paint(inside,cross)
      renderer.setRenderTarget(null)
    }else if(f<.5){
      paint(!inside)
      paint(inside,layer)
      renderer.setRenderTarget(null)
    }else{
      paint(!inside,layer)
      paint(inside)
    }
    params.mixIn.value=pair?f:Math.max(f,1-f)
    params.exposure.value=1-1.28*f*(1-f)
    dissolve.render(renderer)
  }
  function unbind(){
    invalidate()
    dissolve.material.dispose()
    dissolve.dispose()
  }
  return {begin,draw,invalidate,unbind,get active(){return busy}}
}
