// Factory clearcoat, physical tier only. Keep the shared damage and fade uniforms.
export function finish(m) {
  m.metalness = .47;
  m.roughness = .176;
  m.clearcoatRoughness = .045;
  const patch = m.onBeforeCompile;
  m.customProgramCacheKey = () => 'solsticeCoral';
  m.onBeforeCompile = shader => {
    patch(shader);
    shader.fragmentShader = shader.fragmentShader.replace('rwJ * 0.07 * rwK', 'rwJ * 0.009 * rwK');
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      if (vCls < 0.5) {
        vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
        float sky = ray.y + .11 * ray.x;
        float glint = exp(-pow2((sky-.44)*20.)) + .60 * exp(-pow2((sky-.80)*32.));
        outgoingLight *= mix(.54, 1.12, smoothstep(-.3, .53, sky));
        outgoingLight += vec3(.56,.47,.40) * glint;
      }
      #include <opaque_fragment>`);
  };
}
