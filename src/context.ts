import * as T from 'three'

// Only for a permanently discarded document. Release the display buffers
// and let the browser destroy its context as the document stops. Forcing a
// synthetic loss here can leave WebKit counting an already closed canvas.
export function retire(renderer:T.WebGLRenderer){
  renderer.dispose()
  renderer.domElement.width=renderer.domElement.height=1
}

// Three restores its renderer on context restoration. Remove the old
// allocation listeners while the context is still lost. Disposing resources
// after a restore would try to delete old VAOs in the replacement context.
// This releases GPU bindings only. Geometry, images and flight data stay put.
export function unbind(...scenes:T.Scene[]){
  const geometries=new Set<T.BufferGeometry>()
  const materials=new Set<T.Material>()
  const textures=new Set<T.Texture>()
  function texture(value:unknown){
    if(value instanceof T.Texture&&!value.isRenderTargetTexture)textures.add(value)
  }
  for(const scene of scenes)scene.traverse(object=>{
    const mesh=object as T.Mesh
    if(mesh.geometry)geometries.add(mesh.geometry)
    if(mesh.material)for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])materials.add(m)
  })
  for(const m of materials){
    for(const x of Object.values(m))texture(x)
    if(m instanceof T.ShaderMaterial)for(const u of Object.values(m.uniforms))texture(u.value)
    m.dispose()
  }
  for(const geometry of geometries)geometry.dispose()
  for(const t of textures){
    t.dispose()
    if(t instanceof T.DataArrayTexture)t.clearLayerUpdates()
  }
}
