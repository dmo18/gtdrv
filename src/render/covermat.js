// The ground of Miami Beach as one surface (docs/REAL_BUILDINGS.md "The
// ground"): what world/cover.js has on every 2 m, lawn, planting, sand,
// asphalt, paving, pavers, courts, picked per pixel from one byte a cell, each
// in its own picture. The line between two kinds runs smooth through the
// cells, not along their edges.
import * as THREE from 'three';
import { coverGrid } from '../world/cover.js';
import { cityExtra } from './citypatch.js';

// Color over the picture (sRGB hex), the picture (0 slabs, 1 asphalt, 2 grass,
// 3 sand), by kind (world/cover.js COVER).
const KINDS = [[0xd2cbbd, 0], [0x7d7b75, 1], [0x86a95e, 2], [0x5f8a48, 2], [0xf0e0b4, 3], [0xd9a98a, 0], [0x4f86a6, 1], [0xc07a58, 3]];

let mask = null;
function maskTexture() {
  if (mask) return mask;
  const G = coverGrid();
  mask = new THREE.DataTexture(G.data, G.w, G.h, THREE.RedFormat, THREE.UnsignedByteType);
  mask.minFilter = mask.magFilter = THREE.NearestFilter;
  mask.unpackAlignment = 1;
  mask.needsUpdate = true;
  mask.userData.box = new THREE.Vector4(G.x0, G.z0, G.cell, 0);
  return mask;
}

const HEAD = `
uniform sampler2D uCover, uCoverGrass, uCoverAsphalt, uCoverSand;
uniform vec4 uCoverBox;
uniform vec4 uCoverKind[ 8 ];
float rwKind = 2.0;
int rwCoverAt( ivec2 c ) {
	return int( texelFetch( uCover, clamp( c, ivec2( 0 ), textureSize( uCover, 0 ) - 1 ), 0 ).r * 255.0 + 0.5 );
}
`;
const COLOR = `
	{
		vec2 cvW = vRwWp.xz;
		vec2 cvP = ( cvW - uCoverBox.xy ) / uCoverBox.z - 0.5;
		ivec2 cvI = ivec2( floor( cvP ) );
		vec2 cvF = cvP - vec2( cvI );
		int cvK[ 4 ];
		cvK[ 0 ] = rwCoverAt( cvI );
		cvK[ 1 ] = rwCoverAt( cvI + ivec2( 1, 0 ) );
		cvK[ 2 ] = rwCoverAt( cvI + ivec2( 0, 1 ) );
		cvK[ 3 ] = rwCoverAt( cvI + ivec2( 1, 1 ) );
		vec4 cvB = vec4( ( 1.0 - cvF.x ) * ( 1.0 - cvF.y ), cvF.x * ( 1.0 - cvF.y ), ( 1.0 - cvF.x ) * cvF.y, cvF.x * cvF.y );
		// The kind with the most weight here, and the next.
		int cvA = cvK[ 0 ], cvC = cvK[ 0 ];
		float cvWa = -1.0, cvWc = 0.0;
		for ( int a = 0; a < 4; a ++ ) {
			float w = 0.0;
			for ( int b = 0; b < 4; b ++ ) if ( cvK[ b ] == cvK[ a ] ) w += cvB[ b ];
			if ( w > cvWa ) {
				if ( cvK[ a ] != cvA ) { cvC = cvA; cvWc = max( cvWa, 0.0 ); }
				cvA = cvK[ a ]; cvWa = w;
			} else if ( cvK[ a ] != cvA && w > cvWc ) { cvC = cvK[ a ]; cvWc = w; }
		}
		float cvE = max( length( fwidth( cvP ) ) * 0.7, 0.04 );
		float cvM = 0.5 * ( 1.0 - smoothstep( 0.0, cvE, cvWa - cvWc ) );
		vec4 cvQ[ 4 ];
		cvQ[ 0 ] = texture2D( map, vMapUv );
		cvQ[ 1 ] = texture2D( uCoverAsphalt, cvW / 8.0 );
		cvQ[ 2 ] = texture2D( uCoverGrass, cvW / 10.0 );
		cvQ[ 3 ] = texture2D( uCoverSand, cvW / 6.0 );
		vec4 cvU = uCoverKind[ cvA ], cvV = uCoverKind[ cvC ];
		diffuseColor.rgb = mix( cvQ[ int( cvU.a ) ].rgb * cvU.rgb, cvQ[ int( cvV.a ) ].rgb * cvV.rgb, cvM );
		rwKind = cvU.a < 0.5 ? 2.0 : cvU.a < 1.5 ? 1.0 : cvU.a < 2.5 ? 5.0 : 3.0;
	}
`;

/** `mat`: a standard material with the slab picture. Its textures are read on the first compile. */
export function makeCoverMaterial(T, mat) {
  const kinds = KINDS.map(([hex, pic]) => { const c = new THREE.Color().setHex(hex, THREE.SRGBColorSpace); return new THREE.Vector4(c.r, c.g, c.b, pic); });
  cityExtra(mat, 'cover', (shader) => {
    const m = maskTexture();
    Object.assign(shader.uniforms, {
      uCover: { value: m }, uCoverBox: { value: m.userData.box }, uCoverKind: { value: kinds },
      uCoverGrass: { value: T.grass.map }, uCoverAsphalt: { value: T.asphalt.map }, uCoverSand: { value: T.sand.map },
    });
    const at = shader.fragmentShader.indexOf('void main() {');
    const head = shader.fragmentShader.slice(0, at), body = shader.fragmentShader.slice(at)
      .replace('#include <map_fragment>', COLOR)
      .replaceAll('uRwGround', 'rwKind')
      .replace('uRwFx.y > 0.5', 'rwKind > 4.5')
      .replace('float rwDet = uRwDetail;', 'float rwDet = 0.0;');
    shader.fragmentShader = head + HEAD + body;
  });
  return mat;
}
