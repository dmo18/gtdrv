// Factory material pass. Use vehicle-local coordinates for the
// perforated screens and world reflection vectors for the coat highlights.
export function finish(m){
  m.metalness=.58;
  m.roughness=.145;
  m.clearcoatRoughness=.032;
  const patch=m.onBeforeCompile;
  m.customProgramCacheKey=()=>'vesperDetail';
  m.onBeforeCompile=shader=>{
    patch(shader);
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 vPosV=vec3(vObj.xy,abs(vObj.z));
    vec3 rV=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
    if(vCls<0.5){
      float sky=rV.y+.14*rV.x;
      float sheen=exp(-pow2((sky-.36)*17.))+.46*exp(-pow2((sky-.49)*32.));
      float glint=exp(-pow2((sky-.85)*38.));
      outgoingLight*=mix(.72,1.04,smoothstep(-.24,.34,sky));
      outgoingLight+=vec3(.81,.98,1.)*(.38*sheen+.31*glint);
    }
    if(abs(vCls-2.)<.45){
      bool sideV=vPosV.x>-.97 && vPosV.x<-.075 && vPosV.y>.22 && vPosV.y<.79 && vPosV.z>.49;
      bool frontV=vPosV.x>1.79 && vPosV.y>.145 && vPosV.y<.35;
      if(sideV||frontV){
        vec2 coord=vec2(sideV?vPosV.x:vPosV.z,vPosV.y);
        vec2 cell=coord/.019;
        float aa=clamp(length(fwidth(cell))*.5,.025,.49);
        vec2 stride=vec2(1.,1.73205);
        vec2 q=abs(mod(cell,stride)-.5*stride);
        vec2 t=abs(mod(cell+.5*stride,stride)-.5*stride);
        vec2 g=dot(q,q)<dot(t,t)?q:t;
        float mesh=smoothstep(.404-aa,.404+aa,max(g.x,dot(g,vec2(.5,.866))));
        float faceV=sideV?abs(vObjN.z):abs(vObjN.x);
        float grid=mesh*smoothstep(.42,.89,faceV);
        outgoingLight=outgoingLight*.24+vec3(.003,.006,.009)+grid*vec3(.032,.041,.048);
      }
      if(vPosV.x>1.81 && vPosV.y>.35 && vPosV.y<.635 && vPosV.z>.33){
        outgoingLight=vec3(.004,.008,.016)+vec3(.032,.054,.085)*smoothstep(.15,.95,rV.y);
      }
    }
    #include <opaque_fragment>`);
  };
}
