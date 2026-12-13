export function finish(m){
  m.metalness=.57; m.roughness=.188; m.clearcoatRoughness=.045;
  const patch=m.onBeforeCompile;
  m.customProgramCacheKey=()=>'outlawCherry';
  m.onBeforeCompile=shader=>{
    patch(shader);
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 op=vec3(vObj.xy,abs(vObj.z));
    vec3 rr=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
    if(vCls<.5){
      float lane=abs(op.z-.204);
      float px=max(fwidth(lane),.0005);
      float stripe=1.-smoothstep(.134-px,.134+px,lane);
      float line=1.-smoothstep(.003-px,.003+px,abs(lane-.148));
      float sky=rr.y+.14*rr.x;
      float glint=exp(-pow2((sky-.42)*27.))+.68*exp(-pow2((sky-.79)*42.));
      outgoingLight*=mix(.62,1.18,smoothstep(-.34,.49,sky));
      outgoingLight+=vec3(.55,.42,.44)*glint;
      if(op.x>.65||op.x< -1.6||op.y>1.24){
        outgoingLight=mix(outgoingLight,vec3(.007,.0075,.009)+outgoingLight*.06+vec3(.021)*max(0.,sky),max(stripe,line));
      }
    }
    if(abs(vCls-2.)<.4 && op.x>2.05){
      vec2 q=op.zy*vec2(38.,52.);
      float aa=clamp(length(fwidth(q))*.4,.015,.38);
      vec2 mesh=smoothstep(vec2(.39-aa),vec2(.39+aa),abs(fract(q)-.5));
      if((op.y>.53&&op.y<.737&&op.z<.355)||op.y<.347)
        outgoingLight=vec3(.0025,.003,.004)+vec3(.016)*max(mesh.x,mesh.y);
      else if(op.y>.54&&op.y<.727) outgoingLight=vec3(.006,.006,.009)+vec3(.04,.023,.011)*max(0.,rr.y);
    }
    #include <opaque_fragment>`);
  };
}
