var Ps=1;var Ls=3,Ns=0;var Ds=1;var Fs=100;var zs=204,Os=205;var rr=0,sr=1,or=2,si=3,ar=4,lr=5,cr=6,ur=7,Us=0,ks=1,Bs=2;var Sr=1,wr=2,Er=3,Tr=4,Ar=5,Rr=6,Cr=7;var Ir=300;var Hs=302;var hr=1e3,Sn=1001,fr=1002,rn=1003;var Ln=1006;var Gs=1008;var Vs=1009;var Ws=1015;var Nn=1023;var En=2300,oi=2301,ei=2302,dr=2303,pr=2400,mr=2401,gr=2402;var qs=0;var Pr="",Gt="srgb",xr="srgb-linear",_r="linear",ni="srgb";var ii=7680;var Xs=519;var Ys=35044;var wn=2e3,Mr=2001;function _a(r){for(let t=r.length-1;t>=0;--t)if(r[t]>=65535)return!0;return!1}function Ma(r){return ArrayBuffer.isView(r)&&!(r instanceof DataView)}function yr(r){return document.createElementNS("http://www.w3.org/1999/xhtml",r)}var xs={},ai=null;function Ks(r){let t=r[0];if(typeof t=="string"&&t.startsWith("TSL:")){let e=r[1];e&&e.isStackTrace?r[0]+=" "+e.getLocation():r[1]='Stack trace not available. Enable "THREE.Node.captureStackTrace" to capture stack traces.'}return r}function Tt(...r){r=Ks(r);let t="THREE."+r.shift();if(ai)ai("warn",t,...r);else{let e=r[0];e&&e.isStackTrace?console.warn(e.getError(t)):console.warn(t,...r)}}function St(...r){r=Ks(r);let t="THREE."+r.shift();if(ai)ai("error",t,...r);else{let e=r[0];e&&e.isStackTrace?console.error(e.getError(t)):console.error(t,...r)}}function ri(...r){let t=r.join(" ");t in xs||(xs[t]=!0,Tt(...r))}var ya={[rr]:rr,[or]:cr,[ar]:ar,[si]:lr,[sr]:sr,[cr]:or,[ur]:ur,[lr]:si},Ae=class{addEventListener(t,e){this._listeners===void 0&&(this._listeners={});let n=this._listeners;n[t]===void 0&&(n[t]=[]),n[t].indexOf(e)===-1&&n[t].push(e)}hasEventListener(t,e){let n=this._listeners;return n===void 0?!1:n[t]!==void 0&&n[t].indexOf(e)!==-1}removeEventListener(t,e){let n=this._listeners;if(n===void 0)return;let i=n[t];if(i!==void 0){let s=i.indexOf(e);s!==-1&&i.splice(s,1)}}dispatchEvent(t){let e=this._listeners;if(e===void 0)return;let n=e[t.type];if(n!==void 0){t.target=this;let i=n.slice(0);for(let s=0,o=i.length;s<o;s++)i[s].call(this,t);t.target=null}}},Ft=["00","01","02","03","04","05","06","07","08","09","0a","0b","0c","0d","0e","0f","10","11","12","13","14","15","16","17","18","19","1a","1b","1c","1d","1e","1f","20","21","22","23","24","25","26","27","28","29","2a","2b","2c","2d","2e","2f","30","31","32","33","34","35","36","37","38","39","3a","3b","3c","3d","3e","3f","40","41","42","43","44","45","46","47","48","49","4a","4b","4c","4d","4e","4f","50","51","52","53","54","55","56","57","58","59","5a","5b","5c","5d","5e","5f","60","61","62","63","64","65","66","67","68","69","6a","6b","6c","6d","6e","6f","70","71","72","73","74","75","76","77","78","79","7a","7b","7c","7d","7e","7f","80","81","82","83","84","85","86","87","88","89","8a","8b","8c","8d","8e","8f","90","91","92","93","94","95","96","97","98","99","9a","9b","9c","9d","9e","9f","a0","a1","a2","a3","a4","a5","a6","a7","a8","a9","aa","ab","ac","ad","ae","af","b0","b1","b2","b3","b4","b5","b6","b7","b8","b9","ba","bb","bc","bd","be","bf","c0","c1","c2","c3","c4","c5","c6","c7","c8","c9","ca","cb","cc","cd","ce","cf","d0","d1","d2","d3","d4","d5","d6","d7","d8","d9","da","db","dc","dd","de","df","e0","e1","e2","e3","e4","e5","e6","e7","e8","e9","ea","eb","ec","ed","ee","ef","f0","f1","f2","f3","f4","f5","f6","f7","f8","f9","fa","fb","fc","fd","fe","ff"];var F0=Math.PI/180,ba=180/Math.PI;function Dn(){let r=Math.random()*4294967295|0,t=Math.random()*4294967295|0,e=Math.random()*4294967295|0,n=Math.random()*4294967295|0;return(Ft[r&255]+Ft[r>>8&255]+Ft[r>>16&255]+Ft[r>>24&255]+"-"+Ft[t&255]+Ft[t>>8&255]+"-"+Ft[t>>16&15|64]+Ft[t>>24&255]+"-"+Ft[e&63|128]+Ft[e>>8&255]+"-"+Ft[e>>16&255]+Ft[e>>24&255]+Ft[n&255]+Ft[n>>8&255]+Ft[n>>16&255]+Ft[n>>24&255]).toLowerCase()}function pt(r,t,e){return Math.max(t,Math.min(e,r))}function va(r,t){return(r%t+t)%t}function Yi(r,t,e){return(1-e)*r+e*t}function Lr(r){switch(r.constructor){case Uint32Array:return 4294967295;case Uint16Array:return 65535;case Uint8Array:case Uint8ClampedArray:return 255;case Int32Array:return 2147483647;case Int16Array:return 32767;case Int8Array:return 127;default:return}}function Sa(r,t){if(t.constructor===Float32Array)return r;let e=Lr(t);if(e===void 0)throw new Error("THREE.MathUtils: Invalid component type.");return Math.max(r/e,-1)}function wa(r,t){if(t.constructor===Float32Array)return r;let e=Lr(t);if(e===void 0)throw new Error("THREE.MathUtils: Invalid component type.");return Math.round(r*e)}var Fr=class Fr{constructor(t=0,e=0){this.x=t,this.y=e}get width(){return this.x}set width(t){this.x=t}get height(){return this.y}set height(t){this.y=t}set(t,e){return this.x=t,this.y=e,this}setScalar(t){return this.x=t,this.y=t,this}setX(t){return this.x=t,this}setY(t){return this.y=t,this}setComponent(t,e){switch(t){case 0:this.x=e;break;case 1:this.y=e;break;default:throw new Error("THREE.Vector2: index is out of range: "+t)}return this}getComponent(t){switch(t){case 0:return this.x;case 1:return this.y;default:throw new Error("THREE.Vector2: index is out of range: "+t)}}clone(){return new this.constructor(this.x,this.y)}copy(t){return this.x=t.x,this.y=t.y,this}add(t){return this.x+=t.x,this.y+=t.y,this}addScalar(t){return this.x+=t,this.y+=t,this}addVectors(t,e){return this.x=t.x+e.x,this.y=t.y+e.y,this}addScaledVector(t,e){return this.x+=t.x*e,this.y+=t.y*e,this}sub(t){return this.x-=t.x,this.y-=t.y,this}subScalar(t){return this.x-=t,this.y-=t,this}subVectors(t,e){return this.x=t.x-e.x,this.y=t.y-e.y,this}multiply(t){return this.x*=t.x,this.y*=t.y,this}multiplyScalar(t){return this.x*=t,this.y*=t,this}divide(t){return this.x/=t.x,this.y/=t.y,this}divideScalar(t){return this.multiplyScalar(1/t)}applyMatrix3(t){let e=this.x,n=this.y,i=t.elements;return this.x=i[0]*e+i[3]*n+i[6],this.y=i[1]*e+i[4]*n+i[7],this}min(t){return this.x=Math.min(this.x,t.x),this.y=Math.min(this.y,t.y),this}max(t){return this.x=Math.max(this.x,t.x),this.y=Math.max(this.y,t.y),this}clamp(t,e){return this.x=pt(this.x,t.x,e.x),this.y=pt(this.y,t.y,e.y),this}clampScalar(t,e){return this.x=pt(this.x,t,e),this.y=pt(this.y,t,e),this}clampLength(t,e){let n=this.length();return this.divideScalar(n||1).multiplyScalar(pt(n,t,e))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this}negate(){return this.x=-this.x,this.y=-this.y,this}dot(t){return this.x*t.x+this.y*t.y}cross(t){return this.x*t.y-this.y*t.x}lengthSq(){return this.x*this.x+this.y*this.y}length(){return Math.sqrt(this.x*this.x+this.y*this.y)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)}normalize(){return this.divideScalar(this.length()||1)}angle(){return Math.atan2(-this.y,-this.x)+Math.PI}angleTo(t){let e=Math.sqrt(this.lengthSq()*t.lengthSq());if(e===0)return Math.PI/2;let n=this.dot(t)/e;return Math.acos(pt(n,-1,1))}distanceTo(t){return Math.sqrt(this.distanceToSquared(t))}distanceToSquared(t){let e=this.x-t.x,n=this.y-t.y;return e*e+n*n}manhattanDistanceTo(t){return Math.abs(this.x-t.x)+Math.abs(this.y-t.y)}setLength(t){return this.normalize().multiplyScalar(t)}lerp(t,e){return this.x+=(t.x-this.x)*e,this.y+=(t.y-this.y)*e,this}lerpVectors(t,e,n){return this.x=t.x+(e.x-t.x)*n,this.y=t.y+(e.y-t.y)*n,this}equals(t){return t.x===this.x&&t.y===this.y}fromArray(t,e=0){return this.x=t[e],this.y=t[e+1],this}toArray(t=[],e=0){return t[e]=this.x,t[e+1]=this.y,t}fromBufferAttribute(t,e){return this.x=t.getX(e),this.y=t.getY(e),this}rotateAround(t,e){let n=Math.cos(e),i=Math.sin(e),s=this.x-t.x,o=this.y-t.y;return this.x=s*n-o*i+t.x,this.y=s*i+o*n+t.y,this}random(){return this.x=Math.random(),this.y=Math.random(),this}*[Symbol.iterator](){yield this.x,yield this.y}};Fr.prototype.isVector2=!0;var wt=Fr,Zt=class{constructor(t=0,e=0,n=0,i=1){this.isQuaternion=!0,this._x=t,this._y=e,this._z=n,this._w=i}static slerpFlat(t,e,n,i,s,o,a){let u=n[i+0],l=n[i+1],c=n[i+2],h=n[i+3],f=s[o+0],d=s[o+1],x=s[o+2],g=s[o+3];if(h!==g||u!==f||l!==d||c!==x){let p=u*f+l*d+c*x+h*g;p<0&&(f=-f,d=-d,x=-x,g=-g,p=-p);let m=1-a;if(p<.9995){let M=Math.acos(p),_=Math.sin(M);m=Math.sin(m*M)/_,a=Math.sin(a*M)/_,u=u*m+f*a,l=l*m+d*a,c=c*m+x*a,h=h*m+g*a}else{u=u*m+f*a,l=l*m+d*a,c=c*m+x*a,h=h*m+g*a;let M=1/Math.sqrt(u*u+l*l+c*c+h*h);u*=M,l*=M,c*=M,h*=M}}t[e]=u,t[e+1]=l,t[e+2]=c,t[e+3]=h}static multiplyQuaternionsFlat(t,e,n,i,s,o){let a=n[i],u=n[i+1],l=n[i+2],c=n[i+3],h=s[o],f=s[o+1],d=s[o+2],x=s[o+3];return t[e]=a*x+c*h+u*d-l*f,t[e+1]=u*x+c*f+l*h-a*d,t[e+2]=l*x+c*d+a*f-u*h,t[e+3]=c*x-a*h-u*f-l*d,t}get x(){return this._x}set x(t){this._x=t,this._onChangeCallback()}get y(){return this._y}set y(t){this._y=t,this._onChangeCallback()}get z(){return this._z}set z(t){this._z=t,this._onChangeCallback()}get w(){return this._w}set w(t){this._w=t,this._onChangeCallback()}set(t,e,n,i){return this._x=t,this._y=e,this._z=n,this._w=i,this._onChangeCallback(),this}clone(){return new this.constructor(this._x,this._y,this._z,this._w)}copy(t){return this._x=t.x,this._y=t.y,this._z=t.z,this._w=t.w,this._onChangeCallback(),this}setFromEuler(t,e=!0){let n=t._x,i=t._y,s=t._z,o=t._order,a=Math.cos,u=Math.sin,l=a(n/2),c=a(i/2),h=a(s/2),f=u(n/2),d=u(i/2),x=u(s/2);switch(o){case"XYZ":this._x=f*c*h+l*d*x,this._y=l*d*h-f*c*x,this._z=l*c*x+f*d*h,this._w=l*c*h-f*d*x;break;case"YXZ":this._x=f*c*h+l*d*x,this._y=l*d*h-f*c*x,this._z=l*c*x-f*d*h,this._w=l*c*h+f*d*x;break;case"ZXY":this._x=f*c*h-l*d*x,this._y=l*d*h+f*c*x,this._z=l*c*x+f*d*h,this._w=l*c*h-f*d*x;break;case"ZYX":this._x=f*c*h-l*d*x,this._y=l*d*h+f*c*x,this._z=l*c*x-f*d*h,this._w=l*c*h+f*d*x;break;case"YZX":this._x=f*c*h+l*d*x,this._y=l*d*h+f*c*x,this._z=l*c*x-f*d*h,this._w=l*c*h-f*d*x;break;case"XZY":this._x=f*c*h-l*d*x,this._y=l*d*h-f*c*x,this._z=l*c*x+f*d*h,this._w=l*c*h+f*d*x;break;default:Tt("Quaternion: .setFromEuler() encountered an unknown order: "+o)}return e===!0&&this._onChangeCallback(),this}setFromAxisAngle(t,e){let n=e/2,i=Math.sin(n);return this._x=t.x*i,this._y=t.y*i,this._z=t.z*i,this._w=Math.cos(n),this._onChangeCallback(),this}setFromRotationMatrix(t){let e=t.elements,n=e[0],i=e[4],s=e[8],o=e[1],a=e[5],u=e[9],l=e[2],c=e[6],h=e[10],f=n+a+h;if(f>0){let d=.5/Math.sqrt(f+1);this._w=.25/d,this._x=(c-u)*d,this._y=(s-l)*d,this._z=(o-i)*d}else if(n>a&&n>h){let d=2*Math.sqrt(1+n-a-h);this._w=(c-u)/d,this._x=.25*d,this._y=(i+o)/d,this._z=(s+l)/d}else if(a>h){let d=2*Math.sqrt(1+a-n-h);this._w=(s-l)/d,this._x=(i+o)/d,this._y=.25*d,this._z=(u+c)/d}else{let d=2*Math.sqrt(1+h-n-a);this._w=(o-i)/d,this._x=(s+l)/d,this._y=(u+c)/d,this._z=.25*d}return this._onChangeCallback(),this}setFromUnitVectors(t,e){let n=t.dot(e)+1;return n<1e-8?(n=0,Math.abs(t.x)>Math.abs(t.z)?(this._x=-t.y,this._y=t.x,this._z=0,this._w=n):(this._x=0,this._y=-t.z,this._z=t.y,this._w=n)):(this._x=t.y*e.z-t.z*e.y,this._y=t.z*e.x-t.x*e.z,this._z=t.x*e.y-t.y*e.x,this._w=n),this.normalize()}angleTo(t){return 2*Math.acos(Math.abs(pt(this.dot(t),-1,1)))}rotateTowards(t,e){let n=this.angleTo(t);if(n===0)return this;let i=Math.min(1,e/n);return this.slerp(t,i),this}identity(){return this.set(0,0,0,1)}invert(){return this.conjugate()}conjugate(){return this._x*=-1,this._y*=-1,this._z*=-1,this._onChangeCallback(),this}dot(t){return this._x*t._x+this._y*t._y+this._z*t._z+this._w*t._w}lengthSq(){return this._x*this._x+this._y*this._y+this._z*this._z+this._w*this._w}length(){return Math.sqrt(this._x*this._x+this._y*this._y+this._z*this._z+this._w*this._w)}normalize(){let t=this.length();return t===0?(this._x=0,this._y=0,this._z=0,this._w=1):(t=1/t,this._x=this._x*t,this._y=this._y*t,this._z=this._z*t,this._w=this._w*t),this._onChangeCallback(),this}multiply(t){return this.multiplyQuaternions(this,t)}premultiply(t){return this.multiplyQuaternions(t,this)}multiplyQuaternions(t,e){let n=t._x,i=t._y,s=t._z,o=t._w,a=e._x,u=e._y,l=e._z,c=e._w;return this._x=n*c+o*a+i*l-s*u,this._y=i*c+o*u+s*a-n*l,this._z=s*c+o*l+n*u-i*a,this._w=o*c-n*a-i*u-s*l,this._onChangeCallback(),this}slerp(t,e){let n=t._x,i=t._y,s=t._z,o=t._w,a=this.dot(t);a<0&&(n=-n,i=-i,s=-s,o=-o,a=-a);let u=1-e;if(a<.9995){let l=Math.acos(a),c=Math.sin(l);u=Math.sin(u*l)/c,e=Math.sin(e*l)/c,this._x=this._x*u+n*e,this._y=this._y*u+i*e,this._z=this._z*u+s*e,this._w=this._w*u+o*e,this._onChangeCallback()}else this._x=this._x*u+n*e,this._y=this._y*u+i*e,this._z=this._z*u+s*e,this._w=this._w*u+o*e,this.normalize();return this}slerpQuaternions(t,e,n){return this.copy(t).slerp(e,n)}random(){let t=2*Math.PI*Math.random(),e=2*Math.PI*Math.random(),n=Math.random(),i=Math.sqrt(1-n),s=Math.sqrt(n);return this.set(i*Math.sin(t),i*Math.cos(t),s*Math.sin(e),s*Math.cos(e))}equals(t){return t._x===this._x&&t._y===this._y&&t._z===this._z&&t._w===this._w}fromArray(t,e=0){return this._x=t[e],this._y=t[e+1],this._z=t[e+2],this._w=t[e+3],this._onChangeCallback(),this}toArray(t=[],e=0){return t[e]=this._x,t[e+1]=this._y,t[e+2]=this._z,t[e+3]=this._w,t}fromBufferAttribute(t,e){return this._x=t.getX(e),this._y=t.getY(e),this._z=t.getZ(e),this._w=t.getW(e),this._onChangeCallback(),this}toJSON(){return this.toArray()}_onChange(t){return this._onChangeCallback=t,this}_onChangeCallback(){}*[Symbol.iterator](){yield this._x,yield this._y,yield this._z,yield this._w}},zr=class zr{constructor(t=0,e=0,n=0){this.x=t,this.y=e,this.z=n}set(t,e,n){return n===void 0&&(n=this.z),this.x=t,this.y=e,this.z=n,this}setScalar(t){return this.x=t,this.y=t,this.z=t,this}setX(t){return this.x=t,this}setY(t){return this.y=t,this}setZ(t){return this.z=t,this}setComponent(t,e){switch(t){case 0:this.x=e;break;case 1:this.y=e;break;case 2:this.z=e;break;default:throw new Error("THREE.Vector3: index is out of range: "+t)}return this}getComponent(t){switch(t){case 0:return this.x;case 1:return this.y;case 2:return this.z;default:throw new Error("THREE.Vector3: index is out of range: "+t)}}clone(){return new this.constructor(this.x,this.y,this.z)}copy(t){return this.x=t.x,this.y=t.y,this.z=t.z,this}add(t){return this.x+=t.x,this.y+=t.y,this.z+=t.z,this}addScalar(t){return this.x+=t,this.y+=t,this.z+=t,this}addVectors(t,e){return this.x=t.x+e.x,this.y=t.y+e.y,this.z=t.z+e.z,this}addScaledVector(t,e){return this.x+=t.x*e,this.y+=t.y*e,this.z+=t.z*e,this}sub(t){return this.x-=t.x,this.y-=t.y,this.z-=t.z,this}subScalar(t){return this.x-=t,this.y-=t,this.z-=t,this}subVectors(t,e){return this.x=t.x-e.x,this.y=t.y-e.y,this.z=t.z-e.z,this}multiply(t){return this.x*=t.x,this.y*=t.y,this.z*=t.z,this}multiplyScalar(t){return this.x*=t,this.y*=t,this.z*=t,this}multiplyVectors(t,e){return this.x=t.x*e.x,this.y=t.y*e.y,this.z=t.z*e.z,this}applyEuler(t){return this.applyQuaternion(_s.setFromEuler(t))}applyAxisAngle(t,e){return this.applyQuaternion(_s.setFromAxisAngle(t,e))}applyMatrix3(t){let e=this.x,n=this.y,i=this.z,s=t.elements;return this.x=s[0]*e+s[3]*n+s[6]*i,this.y=s[1]*e+s[4]*n+s[7]*i,this.z=s[2]*e+s[5]*n+s[8]*i,this}applyNormalMatrix(t){return this.applyMatrix3(t).normalize()}applyMatrix4(t){let e=this.x,n=this.y,i=this.z,s=t.elements,o=1/(s[3]*e+s[7]*n+s[11]*i+s[15]);return this.x=(s[0]*e+s[4]*n+s[8]*i+s[12])*o,this.y=(s[1]*e+s[5]*n+s[9]*i+s[13])*o,this.z=(s[2]*e+s[6]*n+s[10]*i+s[14])*o,this}applyQuaternion(t){let e=this.x,n=this.y,i=this.z,s=t.x,o=t.y,a=t.z,u=t.w,l=2*(o*i-a*n),c=2*(a*e-s*i),h=2*(s*n-o*e);return this.x=e+u*l+o*h-a*c,this.y=n+u*c+a*l-s*h,this.z=i+u*h+s*c-o*l,this}project(t){return this.applyMatrix4(t.matrixWorldInverse).applyMatrix4(t.projectionMatrix)}unproject(t){return this.applyMatrix4(t.projectionMatrixInverse).applyMatrix4(t.matrixWorld)}transformDirection(t){let e=this.x,n=this.y,i=this.z,s=t.elements;return this.x=s[0]*e+s[4]*n+s[8]*i,this.y=s[1]*e+s[5]*n+s[9]*i,this.z=s[2]*e+s[6]*n+s[10]*i,this.normalize()}divide(t){return this.x/=t.x,this.y/=t.y,this.z/=t.z,this}divideScalar(t){return this.multiplyScalar(1/t)}min(t){return this.x=Math.min(this.x,t.x),this.y=Math.min(this.y,t.y),this.z=Math.min(this.z,t.z),this}max(t){return this.x=Math.max(this.x,t.x),this.y=Math.max(this.y,t.y),this.z=Math.max(this.z,t.z),this}clamp(t,e){return this.x=pt(this.x,t.x,e.x),this.y=pt(this.y,t.y,e.y),this.z=pt(this.z,t.z,e.z),this}clampScalar(t,e){return this.x=pt(this.x,t,e),this.y=pt(this.y,t,e),this.z=pt(this.z,t,e),this}clampLength(t,e){let n=this.length();return this.divideScalar(n||1).multiplyScalar(pt(n,t,e))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this.z=Math.floor(this.z),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this.z=Math.ceil(this.z),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this.z=Math.round(this.z),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this.z=Math.trunc(this.z),this}negate(){return this.x=-this.x,this.y=-this.y,this.z=-this.z,this}dot(t){return this.x*t.x+this.y*t.y+this.z*t.z}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z}length(){return Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)+Math.abs(this.z)}normalize(){return this.divideScalar(this.length()||1)}setLength(t){return this.normalize().multiplyScalar(t)}lerp(t,e){return this.x+=(t.x-this.x)*e,this.y+=(t.y-this.y)*e,this.z+=(t.z-this.z)*e,this}lerpVectors(t,e,n){return this.x=t.x+(e.x-t.x)*n,this.y=t.y+(e.y-t.y)*n,this.z=t.z+(e.z-t.z)*n,this}cross(t){return this.crossVectors(this,t)}crossVectors(t,e){let n=t.x,i=t.y,s=t.z,o=e.x,a=e.y,u=e.z;return this.x=i*u-s*a,this.y=s*o-n*u,this.z=n*a-i*o,this}projectOnVector(t){let e=t.lengthSq();if(e===0)return this.set(0,0,0);let n=t.dot(this)/e;return this.copy(t).multiplyScalar(n)}projectOnPlane(t){return Ki.copy(this).projectOnVector(t),this.sub(Ki)}reflect(t){return this.sub(Ki.copy(t).multiplyScalar(2*this.dot(t)))}angleTo(t){let e=Math.sqrt(this.lengthSq()*t.lengthSq());if(e===0)return Math.PI/2;let n=this.dot(t)/e;return Math.acos(pt(n,-1,1))}distanceTo(t){return Math.sqrt(this.distanceToSquared(t))}distanceToSquared(t){let e=this.x-t.x,n=this.y-t.y,i=this.z-t.z;return e*e+n*n+i*i}manhattanDistanceTo(t){return Math.abs(this.x-t.x)+Math.abs(this.y-t.y)+Math.abs(this.z-t.z)}setFromSpherical(t){return this.setFromSphericalCoords(t.radius,t.phi,t.theta)}setFromSphericalCoords(t,e,n){let i=Math.sin(e)*t;return this.x=i*Math.sin(n),this.y=Math.cos(e)*t,this.z=i*Math.cos(n),this}setFromCylindrical(t){return this.setFromCylindricalCoords(t.radius,t.theta,t.y)}setFromCylindricalCoords(t,e,n){return this.x=t*Math.sin(e),this.y=n,this.z=t*Math.cos(e),this}setFromMatrixPosition(t){let e=t.elements;return this.x=e[12],this.y=e[13],this.z=e[14],this}setFromMatrixScale(t){let e=this.setFromMatrixColumn(t,0).length(),n=this.setFromMatrixColumn(t,1).length(),i=this.setFromMatrixColumn(t,2).length();return this.x=e,this.y=n,this.z=i,this}setFromMatrixColumn(t,e){return this.fromArray(t.elements,e*4)}setFromMatrix3Column(t,e){return this.fromArray(t.elements,e*3)}setFromEuler(t){return this.x=t._x,this.y=t._y,this.z=t._z,this}setFromColor(t){return this.x=t.r,this.y=t.g,this.z=t.b,this}equals(t){return t.x===this.x&&t.y===this.y&&t.z===this.z}fromArray(t,e=0){return this.x=t[e],this.y=t[e+1],this.z=t[e+2],this}toArray(t=[],e=0){return t[e]=this.x,t[e+1]=this.y,t[e+2]=this.z,t}fromBufferAttribute(t,e){return this.x=t.getX(e),this.y=t.getY(e),this.z=t.getZ(e),this}random(){return this.x=Math.random(),this.y=Math.random(),this.z=Math.random(),this}randomDirection(){let t=Math.random()*Math.PI*2,e=Math.random()*2-1,n=Math.sqrt(1-e*e);return this.x=n*Math.cos(t),this.y=e,this.z=n*Math.sin(t),this}*[Symbol.iterator](){yield this.x,yield this.y,yield this.z}};zr.prototype.isVector3=!0;var k=zr,Ki=new k,_s=new Zt,Or=class Or{constructor(t,e,n,i,s,o,a,u,l){this.elements=[1,0,0,0,1,0,0,0,1],t!==void 0&&this.set(t,e,n,i,s,o,a,u,l)}set(t,e,n,i,s,o,a,u,l){let c=this.elements;return c[0]=t,c[1]=i,c[2]=a,c[3]=e,c[4]=s,c[5]=u,c[6]=n,c[7]=o,c[8]=l,this}identity(){return this.set(1,0,0,0,1,0,0,0,1),this}copy(t){let e=this.elements,n=t.elements;return e[0]=n[0],e[1]=n[1],e[2]=n[2],e[3]=n[3],e[4]=n[4],e[5]=n[5],e[6]=n[6],e[7]=n[7],e[8]=n[8],this}extractBasis(t,e,n){return t.setFromMatrix3Column(this,0),e.setFromMatrix3Column(this,1),n.setFromMatrix3Column(this,2),this}setFromMatrix4(t){let e=t.elements;return this.set(e[0],e[4],e[8],e[1],e[5],e[9],e[2],e[6],e[10]),this}multiply(t){return this.multiplyMatrices(this,t)}premultiply(t){return this.multiplyMatrices(t,this)}multiplyMatrices(t,e){let n=t.elements,i=e.elements,s=this.elements,o=n[0],a=n[3],u=n[6],l=n[1],c=n[4],h=n[7],f=n[2],d=n[5],x=n[8],g=i[0],p=i[3],m=i[6],M=i[1],_=i[4],b=i[7],S=i[2],E=i[5],I=i[8];return s[0]=o*g+a*M+u*S,s[3]=o*p+a*_+u*E,s[6]=o*m+a*b+u*I,s[1]=l*g+c*M+h*S,s[4]=l*p+c*_+h*E,s[7]=l*m+c*b+h*I,s[2]=f*g+d*M+x*S,s[5]=f*p+d*_+x*E,s[8]=f*m+d*b+x*I,this}multiplyScalar(t){let e=this.elements;return e[0]*=t,e[3]*=t,e[6]*=t,e[1]*=t,e[4]*=t,e[7]*=t,e[2]*=t,e[5]*=t,e[8]*=t,this}determinant(){let t=this.elements,e=t[0],n=t[1],i=t[2],s=t[3],o=t[4],a=t[5],u=t[6],l=t[7],c=t[8];return e*o*c-e*a*l-n*s*c+n*a*u+i*s*l-i*o*u}invert(){let t=this.elements,e=t[0],n=t[1],i=t[2],s=t[3],o=t[4],a=t[5],u=t[6],l=t[7],c=t[8],h=c*o-a*l,f=a*u-c*s,d=l*s-o*u,x=e*h+n*f+i*d;if(x===0)return this.set(0,0,0,0,0,0,0,0,0);let g=1/x;return t[0]=h*g,t[1]=(i*l-c*n)*g,t[2]=(a*n-i*o)*g,t[3]=f*g,t[4]=(c*e-i*u)*g,t[5]=(i*s-a*e)*g,t[6]=d*g,t[7]=(n*u-l*e)*g,t[8]=(o*e-n*s)*g,this}transpose(){let t,e=this.elements;return t=e[1],e[1]=e[3],e[3]=t,t=e[2],e[2]=e[6],e[6]=t,t=e[5],e[5]=e[7],e[7]=t,this}getNormalMatrix(t){return this.setFromMatrix4(t).invert().transpose()}transposeIntoArray(t){let e=this.elements;return t[0]=e[0],t[1]=e[3],t[2]=e[6],t[3]=e[1],t[4]=e[4],t[5]=e[7],t[6]=e[2],t[7]=e[5],t[8]=e[8],this}setUvTransform(t,e,n,i,s,o,a){let u=Math.cos(s),l=Math.sin(s);return this.set(n*u,n*l,-n*(u*o+l*a)+o+t,-i*l,i*u,-i*(-l*o+u*a)+a+e,0,0,1),this}scale(t,e){return ri("Matrix3: .scale() is deprecated. Use .makeScale() instead."),this.premultiply(Zi.makeScale(t,e)),this}rotate(t){return ri("Matrix3: .rotate() is deprecated. Use .makeRotation() instead."),this.premultiply(Zi.makeRotation(-t)),this}translate(t,e){return ri("Matrix3: .translate() is deprecated. Use .makeTranslation() instead."),this.premultiply(Zi.makeTranslation(t,e)),this}makeTranslation(t,e){return t.isVector2?this.set(1,0,t.x,0,1,t.y,0,0,1):this.set(1,0,t,0,1,e,0,0,1),this}makeRotation(t){let e=Math.cos(t),n=Math.sin(t);return this.set(e,-n,0,n,e,0,0,0,1),this}makeScale(t,e){return this.set(t,0,0,0,e,0,0,0,1),this}equals(t){let e=this.elements,n=t.elements;for(let i=0;i<9;i++)if(e[i]!==n[i])return!1;return!0}fromArray(t,e=0){for(let n=0;n<9;n++)this.elements[n]=t[n+e];return this}toArray(t=[],e=0){let n=this.elements;return t[e]=n[0],t[e+1]=n[1],t[e+2]=n[2],t[e+3]=n[3],t[e+4]=n[4],t[e+5]=n[5],t[e+6]=n[6],t[e+7]=n[7],t[e+8]=n[8],t}clone(){return new this.constructor().fromArray(this.elements)}};Or.prototype.isMatrix3=!0;var ot=Or,Zi=new ot,Ms=new ot().set(.4123908,.3575843,.1804808,.212639,.7151687,.0721923,.0193308,.1191948,.9505322),ys=new ot().set(3.2409699,-1.5373832,-.4986108,-.9692436,1.8759675,.0415551,.0556301,-.203977,1.0569715);function Ea(){let r={enabled:!0,workingColorSpace:xr,spaces:{},convert:function(i,s,o){return this.enabled===!1||s===o||!s||!o||(this.spaces[s].transfer===ni&&(i.r=pe(i.r),i.g=pe(i.g),i.b=pe(i.b)),this.spaces[s].primaries!==this.spaces[o].primaries&&(i.applyMatrix3(this.spaces[s].toXYZ),i.applyMatrix3(this.spaces[o].fromXYZ)),this.spaces[o].transfer===ni&&(i.r=nn(i.r),i.g=nn(i.g),i.b=nn(i.b))),i},workingToColorSpace:function(i,s){return this.convert(i,this.workingColorSpace,s)},colorSpaceToWorking:function(i,s){return this.convert(i,s,this.workingColorSpace)},getPrimaries:function(i){return this.spaces[i].primaries},getTransfer:function(i){return i===Pr?_r:this.spaces[i].transfer},getToneMappingMode:function(i){return this.spaces[i].outputColorSpaceConfig.toneMappingMode||"standard"},getLuminanceCoefficients:function(i,s=this.workingColorSpace){return i.fromArray(this.spaces[s].luminanceCoefficients)},define:function(i){Object.assign(this.spaces,i)},_getMatrix:function(i,s,o){return i.copy(this.spaces[o].fromXYZ).multiply(this.spaces[s].toXYZ)},_getDrawingBufferColorSpace:function(i){return this.spaces[i].outputColorSpaceConfig.drawingBufferColorSpace},_getUnpackColorSpace:function(i=this.workingColorSpace){return this.spaces[i].workingColorSpaceConfig.unpackColorSpace}},t=[.64,.33,.3,.6,.15,.06],e=[.2126,.7152,.0722],n=[.3127,.329];return r.define({[xr]:{primaries:t,whitePoint:n,transfer:_r,toXYZ:Ms,fromXYZ:ys,luminanceCoefficients:e,workingColorSpaceConfig:{unpackColorSpace:Gt},outputColorSpaceConfig:{drawingBufferColorSpace:Gt}},[Gt]:{primaries:t,whitePoint:n,transfer:ni,toXYZ:Ms,fromXYZ:ys,luminanceCoefficients:e,outputColorSpaceConfig:{drawingBufferColorSpace:Gt}}}),r}var Qt=Ea();function pe(r){return r<.04045?r*.0773993808:Math.pow(r*.9478672986+.0521327014,2.4)}function nn(r){return r<.0031308?r*12.92:1.055*Math.pow(r,.41666)-.055}var Ye,li=class{static getDataURL(t,e="image/png"){if(/^data:/i.test(t.src)||typeof HTMLCanvasElement>"u")return t.src;let n;if(t instanceof HTMLCanvasElement)n=t;else{Ye===void 0&&(Ye=yr("canvas")),Ye.width=t.width,Ye.height=t.height;let i=Ye.getContext("2d");t instanceof ImageData?i.putImageData(t,0,0):i.drawImage(t,0,0,t.width,t.height),n=Ye}return n.toDataURL(e)}static sRGBToLinear(t){if(typeof HTMLImageElement<"u"&&t instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&t instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&t instanceof ImageBitmap){let e=yr("canvas");e.width=t.width,e.height=t.height;let n=e.getContext("2d");n.drawImage(t,0,0,t.width,t.height);let i=n.getImageData(0,0,t.width,t.height),s=i.data;for(let o=0;o<s.length;o++)s[o]=pe(s[o]/255)*255;return n.putImageData(i,0,0),e}else if(t.data){let e=t.data.slice(0);for(let n=0;n<e.length;n++)e instanceof Uint8Array||e instanceof Uint8ClampedArray?e[n]=Math.floor(pe(e[n]/255)*255):e[n]=pe(e[n]);return{data:e,width:t.width,height:t.height}}else return Tt("ImageUtils.sRGBToLinear(): Unsupported image type. No color space conversion applied."),t}},Ta=0,ci=class{constructor(t=null){this.isTextureSource=!0,Object.defineProperty(this,"id",{value:Ta++}),this.uuid=Dn(),this.data=t,this.dataReady=!0,this.version=0}getSize(t){let e=this.data;return typeof HTMLVideoElement<"u"&&e instanceof HTMLVideoElement?t.set(e.videoWidth,e.videoHeight,0):typeof VideoFrame<"u"&&e instanceof VideoFrame?t.set(e.displayWidth,e.displayHeight,0):e!==null?t.set(e.width||0,e.height||0,e.depth||0):t.set(0,0,0),t}set needsUpdate(t){t===!0&&this.version++}toJSON(t){let e=t===void 0||typeof t=="string";if(!e&&t.images[this.uuid]!==void 0)return t.images[this.uuid];let n={uuid:this.uuid,url:""},i=this.data;if(i!==null){let s;if(Array.isArray(i)){s=[];for(let o=0,a=i.length;o<a;o++)i[o].isDataTexture?s.push(Ji(i[o].image)):s.push(Ji(i[o]))}else s=Ji(i);n.url=s}return e||(t.images[this.uuid]=n),n}};function Ji(r){return typeof HTMLImageElement<"u"&&r instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&r instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&r instanceof ImageBitmap?li.getDataURL(r):r.data?{data:Array.from(r.data),width:r.width,height:r.height,type:r.data.constructor.name}:(Tt("Texture: Unable to serialize Texture."),{})}var Aa=0,ji=new k,Oe=class r extends Ae{constructor(t=r.DEFAULT_IMAGE,e=r.DEFAULT_MAPPING,n=Sn,i=Sn,s=Ln,o=Gs,a=Nn,u=Vs,l=r.DEFAULT_ANISOTROPY,c=Pr){super(),this.isTexture=!0,Object.defineProperty(this,"id",{value:Aa++}),this.uuid=Dn(),this.name="",this.source=new ci(t),this.mipmaps=[],this.mapping=e,this.channel=0,this.wrapS=n,this.wrapT=i,this.magFilter=s,this.minFilter=o,this.anisotropy=l,this.format=a,this.internalFormat=null,this.type=u,this.offset=new wt(0,0),this.repeat=new wt(1,1),this.center=new wt(0,0),this.rotation=0,this.matrixAutoUpdate=!0,this.matrix=new ot,this.generateMipmaps=!0,this.mipmapsAutoUpdate=!0,this.premultiplyAlpha=!1,this.flipY=!0,this.unpackAlignment=4,this.colorSpace=c,this.userData={},this.updateRanges=[],this.version=0,this.onUpdate=null,this.renderTarget=null,this.isRenderTargetTexture=!1,this.isArrayTexture=!!(t&&t.depth&&t.depth>1),this.pmremVersion=0,this.isPMREMTexture=!1,this.normalized=!1}get width(){return this.source.getSize(ji).x}get height(){return this.source.getSize(ji).y}get depth(){return this.source.getSize(ji).z}get image(){return this.source.data}set image(t){this.source.data=t}updateMatrix(){this.matrix.setUvTransform(this.offset.x,this.offset.y,this.repeat.x,this.repeat.y,this.rotation,this.center.x,this.center.y)}addUpdateRange(t,e){this.updateRanges.push({start:t,count:e})}clearUpdateRanges(){this.updateRanges.length=0}clone(){return new this.constructor().copy(this)}copy(t){return this.name=t.name,this.source=t.source,this.mipmaps=t.mipmaps.slice(0),this.mapping=t.mapping,this.channel=t.channel,this.wrapS=t.wrapS,this.wrapT=t.wrapT,this.magFilter=t.magFilter,this.minFilter=t.minFilter,this.anisotropy=t.anisotropy,this.format=t.format,this.internalFormat=t.internalFormat,this.type=t.type,this.normalized=t.normalized,this.offset.copy(t.offset),this.repeat.copy(t.repeat),this.center.copy(t.center),this.rotation=t.rotation,this.matrixAutoUpdate=t.matrixAutoUpdate,this.matrix.copy(t.matrix),this.generateMipmaps=t.generateMipmaps,this.mipmapsAutoUpdate=t.mipmapsAutoUpdate,this.premultiplyAlpha=t.premultiplyAlpha,this.flipY=t.flipY,this.unpackAlignment=t.unpackAlignment,this.colorSpace=t.colorSpace,this.renderTarget=t.renderTarget,this.isRenderTargetTexture=t.isRenderTargetTexture,this.isPMREMTexture=t.isPMREMTexture,this.isArrayTexture=t.isArrayTexture,this.userData=JSON.parse(JSON.stringify(t.userData)),this.needsUpdate=!0,this}setValues(t){for(let e in t){let n=t[e];if(n===void 0){Tt(`Texture.setValues(): parameter '${e}' has value of undefined.`);continue}let i=this[e];if(i===void 0){Tt(`Texture.setValues(): property '${e}' does not exist.`);continue}i&&n&&i.isVector2&&n.isVector2||i&&n&&i.isVector3&&n.isVector3||i&&n&&i.isMatrix3&&n.isMatrix3?i.copy(n):this[e]=n}}toJSON(t){let e=t===void 0||typeof t=="string";if(!e&&t.textures[this.uuid]!==void 0)return t.textures[this.uuid];let n={metadata:{version:4.7,type:"Texture",generator:"Texture.toJSON"},uuid:this.uuid,name:this.name,image:this.source.toJSON(t).uuid,mapping:this.mapping,channel:this.channel,repeat:[this.repeat.x,this.repeat.y],offset:[this.offset.x,this.offset.y],center:[this.center.x,this.center.y],rotation:this.rotation,wrap:[this.wrapS,this.wrapT],format:this.format,internalFormat:this.internalFormat,type:this.type,normalized:this.normalized,colorSpace:this.colorSpace,minFilter:this.minFilter,magFilter:this.magFilter,anisotropy:this.anisotropy,flipY:this.flipY,generateMipmaps:this.generateMipmaps,mipmapsAutoUpdate:this.mipmapsAutoUpdate,premultiplyAlpha:this.premultiplyAlpha,unpackAlignment:this.unpackAlignment};return Object.keys(this.userData).length>0&&(n.userData=this.userData),e||(t.textures[this.uuid]=n),n}dispose(){this.dispatchEvent({type:"dispose"})}transformUv(t){if(this.mapping!==Ir)return t;if(t.applyMatrix3(this.matrix),t.x<0||t.x>1)switch(this.wrapS){case hr:t.x=t.x-Math.floor(t.x);break;case Sn:t.x=t.x<0?0:1;break;case fr:Math.abs(Math.floor(t.x)%2)===1?t.x=Math.ceil(t.x)-t.x:t.x=t.x-Math.floor(t.x);break}if(t.y<0||t.y>1)switch(this.wrapT){case hr:t.y=t.y-Math.floor(t.y);break;case Sn:t.y=t.y<0?0:1;break;case fr:Math.abs(Math.floor(t.y)%2)===1?t.y=Math.ceil(t.y)-t.y:t.y=t.y-Math.floor(t.y);break}return this.flipY&&(t.y=1-t.y),t}set needsUpdate(t){t===!0&&(this.version++,this.source.needsUpdate=!0)}set needsPMREMUpdate(t){t===!0&&this.pmremVersion++}};Oe.DEFAULT_IMAGE=null;Oe.DEFAULT_MAPPING=Ir;Oe.DEFAULT_ANISOTROPY=1;var Ur=class Ur{constructor(t=0,e=0,n=0,i=1){this.x=t,this.y=e,this.z=n,this.w=i}get width(){return this.z}set width(t){this.z=t}get height(){return this.w}set height(t){this.w=t}set(t,e,n,i){return this.x=t,this.y=e,this.z=n,this.w=i,this}setScalar(t){return this.x=t,this.y=t,this.z=t,this.w=t,this}setX(t){return this.x=t,this}setY(t){return this.y=t,this}setZ(t){return this.z=t,this}setW(t){return this.w=t,this}setComponent(t,e){switch(t){case 0:this.x=e;break;case 1:this.y=e;break;case 2:this.z=e;break;case 3:this.w=e;break;default:throw new Error("THREE.Vector4: index is out of range: "+t)}return this}getComponent(t){switch(t){case 0:return this.x;case 1:return this.y;case 2:return this.z;case 3:return this.w;default:throw new Error("THREE.Vector4: index is out of range: "+t)}}clone(){return new this.constructor(this.x,this.y,this.z,this.w)}copy(t){return this.x=t.x,this.y=t.y,this.z=t.z,this.w=t.w!==void 0?t.w:1,this}add(t){return this.x+=t.x,this.y+=t.y,this.z+=t.z,this.w+=t.w,this}addScalar(t){return this.x+=t,this.y+=t,this.z+=t,this.w+=t,this}addVectors(t,e){return this.x=t.x+e.x,this.y=t.y+e.y,this.z=t.z+e.z,this.w=t.w+e.w,this}addScaledVector(t,e){return this.x+=t.x*e,this.y+=t.y*e,this.z+=t.z*e,this.w+=t.w*e,this}sub(t){return this.x-=t.x,this.y-=t.y,this.z-=t.z,this.w-=t.w,this}subScalar(t){return this.x-=t,this.y-=t,this.z-=t,this.w-=t,this}subVectors(t,e){return this.x=t.x-e.x,this.y=t.y-e.y,this.z=t.z-e.z,this.w=t.w-e.w,this}multiply(t){return this.x*=t.x,this.y*=t.y,this.z*=t.z,this.w*=t.w,this}multiplyScalar(t){return this.x*=t,this.y*=t,this.z*=t,this.w*=t,this}applyMatrix4(t){let e=this.x,n=this.y,i=this.z,s=this.w,o=t.elements;return this.x=o[0]*e+o[4]*n+o[8]*i+o[12]*s,this.y=o[1]*e+o[5]*n+o[9]*i+o[13]*s,this.z=o[2]*e+o[6]*n+o[10]*i+o[14]*s,this.w=o[3]*e+o[7]*n+o[11]*i+o[15]*s,this}divide(t){return this.x/=t.x,this.y/=t.y,this.z/=t.z,this.w/=t.w,this}divideScalar(t){return this.multiplyScalar(1/t)}setAxisAngleFromQuaternion(t){this.w=2*Math.acos(t.w);let e=Math.sqrt(1-t.w*t.w);return e<1e-4?(this.x=1,this.y=0,this.z=0):(this.x=t.x/e,this.y=t.y/e,this.z=t.z/e),this}setAxisAngleFromRotationMatrix(t){let e,n,i,s,u=t.elements,l=u[0],c=u[4],h=u[8],f=u[1],d=u[5],x=u[9],g=u[2],p=u[6],m=u[10];if(Math.abs(c-f)<.01&&Math.abs(h-g)<.01&&Math.abs(x-p)<.01){if(Math.abs(c+f)<.1&&Math.abs(h+g)<.1&&Math.abs(x+p)<.1&&Math.abs(l+d+m-3)<.1)return this.set(1,0,0,0),this;e=Math.PI;let _=(l+1)/2,b=(d+1)/2,S=(m+1)/2,E=(c+f)/4,I=(h+g)/4,R=(x+p)/4;return _>b&&_>S?_<.01?(n=0,i=.707106781,s=.707106781):(n=Math.sqrt(_),i=E/n,s=I/n):b>S?b<.01?(n=.707106781,i=0,s=.707106781):(i=Math.sqrt(b),n=E/i,s=R/i):S<.01?(n=.707106781,i=.707106781,s=0):(s=Math.sqrt(S),n=I/s,i=R/s),this.set(n,i,s,e),this}let M=Math.sqrt((p-x)*(p-x)+(h-g)*(h-g)+(f-c)*(f-c));return Math.abs(M)<.001&&(M=1),this.x=(p-x)/M,this.y=(h-g)/M,this.z=(f-c)/M,this.w=Math.acos((l+d+m-1)/2),this}setFromMatrixPosition(t){let e=t.elements;return this.x=e[12],this.y=e[13],this.z=e[14],this.w=e[15],this}min(t){return this.x=Math.min(this.x,t.x),this.y=Math.min(this.y,t.y),this.z=Math.min(this.z,t.z),this.w=Math.min(this.w,t.w),this}max(t){return this.x=Math.max(this.x,t.x),this.y=Math.max(this.y,t.y),this.z=Math.max(this.z,t.z),this.w=Math.max(this.w,t.w),this}clamp(t,e){return this.x=pt(this.x,t.x,e.x),this.y=pt(this.y,t.y,e.y),this.z=pt(this.z,t.z,e.z),this.w=pt(this.w,t.w,e.w),this}clampScalar(t,e){return this.x=pt(this.x,t,e),this.y=pt(this.y,t,e),this.z=pt(this.z,t,e),this.w=pt(this.w,t,e),this}clampLength(t,e){let n=this.length();return this.divideScalar(n||1).multiplyScalar(pt(n,t,e))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this.z=Math.floor(this.z),this.w=Math.floor(this.w),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this.z=Math.ceil(this.z),this.w=Math.ceil(this.w),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this.z=Math.round(this.z),this.w=Math.round(this.w),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this.z=Math.trunc(this.z),this.w=Math.trunc(this.w),this}negate(){return this.x=-this.x,this.y=-this.y,this.z=-this.z,this.w=-this.w,this}dot(t){return this.x*t.x+this.y*t.y+this.z*t.z+this.w*t.w}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w}length(){return Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)+Math.abs(this.z)+Math.abs(this.w)}normalize(){return this.divideScalar(this.length()||1)}setLength(t){return this.normalize().multiplyScalar(t)}lerp(t,e){return this.x+=(t.x-this.x)*e,this.y+=(t.y-this.y)*e,this.z+=(t.z-this.z)*e,this.w+=(t.w-this.w)*e,this}lerpVectors(t,e,n){return this.x=t.x+(e.x-t.x)*n,this.y=t.y+(e.y-t.y)*n,this.z=t.z+(e.z-t.z)*n,this.w=t.w+(e.w-t.w)*n,this}equals(t){return t.x===this.x&&t.y===this.y&&t.z===this.z&&t.w===this.w}fromArray(t,e=0){return this.x=t[e],this.y=t[e+1],this.z=t[e+2],this.w=t[e+3],this}toArray(t=[],e=0){return t[e]=this.x,t[e+1]=this.y,t[e+2]=this.z,t[e+3]=this.w,t}fromBufferAttribute(t,e){return this.x=t.getX(e),this.y=t.getY(e),this.z=t.getZ(e),this.w=t.getW(e),this}random(){return this.x=Math.random(),this.y=Math.random(),this.z=Math.random(),this.w=Math.random(),this}*[Symbol.iterator](){yield this.x,yield this.y,yield this.z,yield this.w}};Ur.prototype.isVector4=!0;var Tn=Ur;var Si=class Si{constructor(t,e,n,i,s,o,a,u,l,c,h,f,d,x,g,p){this.elements=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],t!==void 0&&this.set(t,e,n,i,s,o,a,u,l,c,h,f,d,x,g,p)}set(t,e,n,i,s,o,a,u,l,c,h,f,d,x,g,p){let m=this.elements;return m[0]=t,m[4]=e,m[8]=n,m[12]=i,m[1]=s,m[5]=o,m[9]=a,m[13]=u,m[2]=l,m[6]=c,m[10]=h,m[14]=f,m[3]=d,m[7]=x,m[11]=g,m[15]=p,this}identity(){return this.set(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1),this}clone(){return new Si().fromArray(this.elements)}copy(t){let e=this.elements,n=t.elements;return e[0]=n[0],e[1]=n[1],e[2]=n[2],e[3]=n[3],e[4]=n[4],e[5]=n[5],e[6]=n[6],e[7]=n[7],e[8]=n[8],e[9]=n[9],e[10]=n[10],e[11]=n[11],e[12]=n[12],e[13]=n[13],e[14]=n[14],e[15]=n[15],this}copyPosition(t){let e=this.elements,n=t.elements;return e[12]=n[12],e[13]=n[13],e[14]=n[14],this}setFromMatrix3(t){let e=t.elements;return this.set(e[0],e[3],e[6],0,e[1],e[4],e[7],0,e[2],e[5],e[8],0,0,0,0,1),this}extractBasis(t,e,n){return this.determinantAffine()===0?(t.set(1,0,0),e.set(0,1,0),n.set(0,0,1),this):(t.setFromMatrixColumn(this,0),e.setFromMatrixColumn(this,1),n.setFromMatrixColumn(this,2),this)}makeBasis(t,e,n){return this.set(t.x,e.x,n.x,0,t.y,e.y,n.y,0,t.z,e.z,n.z,0,0,0,0,1),this}extractRotation(t){if(t.determinantAffine()===0)return this.identity();let e=this.elements,n=t.elements,i=1/Ke.setFromMatrixColumn(t,0).length(),s=1/Ke.setFromMatrixColumn(t,1).length(),o=1/Ke.setFromMatrixColumn(t,2).length();return e[0]=n[0]*i,e[1]=n[1]*i,e[2]=n[2]*i,e[3]=0,e[4]=n[4]*s,e[5]=n[5]*s,e[6]=n[6]*s,e[7]=0,e[8]=n[8]*o,e[9]=n[9]*o,e[10]=n[10]*o,e[11]=0,e[12]=0,e[13]=0,e[14]=0,e[15]=1,this}makeRotationFromEuler(t){let e=this.elements,n=t.x,i=t.y,s=t.z,o=Math.cos(n),a=Math.sin(n),u=Math.cos(i),l=Math.sin(i),c=Math.cos(s),h=Math.sin(s);if(t.order==="XYZ"){let f=o*c,d=o*h,x=a*c,g=a*h;e[0]=u*c,e[4]=-u*h,e[8]=l,e[1]=d+x*l,e[5]=f-g*l,e[9]=-a*u,e[2]=g-f*l,e[6]=x+d*l,e[10]=o*u}else if(t.order==="YXZ"){let f=u*c,d=u*h,x=l*c,g=l*h;e[0]=f+g*a,e[4]=x*a-d,e[8]=o*l,e[1]=o*h,e[5]=o*c,e[9]=-a,e[2]=d*a-x,e[6]=g+f*a,e[10]=o*u}else if(t.order==="ZXY"){let f=u*c,d=u*h,x=l*c,g=l*h;e[0]=f-g*a,e[4]=-o*h,e[8]=x+d*a,e[1]=d+x*a,e[5]=o*c,e[9]=g-f*a,e[2]=-o*l,e[6]=a,e[10]=o*u}else if(t.order==="ZYX"){let f=o*c,d=o*h,x=a*c,g=a*h;e[0]=u*c,e[4]=x*l-d,e[8]=f*l+g,e[1]=u*h,e[5]=g*l+f,e[9]=d*l-x,e[2]=-l,e[6]=a*u,e[10]=o*u}else if(t.order==="YZX"){let f=o*u,d=o*l,x=a*u,g=a*l;e[0]=u*c,e[4]=g-f*h,e[8]=x*h+d,e[1]=h,e[5]=o*c,e[9]=-a*c,e[2]=-l*c,e[6]=d*h+x,e[10]=f-g*h}else if(t.order==="XZY"){let f=o*u,d=o*l,x=a*u,g=a*l;e[0]=u*c,e[4]=-h,e[8]=l*c,e[1]=f*h+g,e[5]=o*c,e[9]=d*h-x,e[2]=x*h-d,e[6]=a*c,e[10]=g*h+f}return e[3]=0,e[7]=0,e[11]=0,e[12]=0,e[13]=0,e[14]=0,e[15]=1,this}makeRotationFromQuaternion(t){return this.compose(Ra,t,Ca)}lookAt(t,e,n){let i=this.elements;return Yt.subVectors(t,e),Yt.lengthSq()===0&&(Yt.z=1),Yt.normalize(),Se.crossVectors(n,Yt),Se.lengthSq()===0&&(Math.abs(n.z)===1?Yt.x+=1e-4:Yt.z+=1e-4,Yt.normalize(),Se.crossVectors(n,Yt)),Se.normalize(),Yn.crossVectors(Yt,Se),i[0]=Se.x,i[4]=Yn.x,i[8]=Yt.x,i[1]=Se.y,i[5]=Yn.y,i[9]=Yt.y,i[2]=Se.z,i[6]=Yn.z,i[10]=Yt.z,this}multiply(t){return this.multiplyMatrices(this,t)}premultiply(t){return this.multiplyMatrices(t,this)}multiplyMatrices(t,e){let n=t.elements,i=e.elements,s=this.elements,o=n[0],a=n[4],u=n[8],l=n[12],c=n[1],h=n[5],f=n[9],d=n[13],x=n[2],g=n[6],p=n[10],m=n[14],M=n[3],_=n[7],b=n[11],S=n[15],E=i[0],I=i[4],R=i[8],v=i[12],w=i[1],T=i[5],P=i[9],A=i[13],C=i[2],L=i[6],O=i[10],z=i[14],B=i[3],N=i[7],G=i[11],V=i[15];return s[0]=o*E+a*w+u*C+l*B,s[4]=o*I+a*T+u*L+l*N,s[8]=o*R+a*P+u*O+l*G,s[12]=o*v+a*A+u*z+l*V,s[1]=c*E+h*w+f*C+d*B,s[5]=c*I+h*T+f*L+d*N,s[9]=c*R+h*P+f*O+d*G,s[13]=c*v+h*A+f*z+d*V,s[2]=x*E+g*w+p*C+m*B,s[6]=x*I+g*T+p*L+m*N,s[10]=x*R+g*P+p*O+m*G,s[14]=x*v+g*A+p*z+m*V,s[3]=M*E+_*w+b*C+S*B,s[7]=M*I+_*T+b*L+S*N,s[11]=M*R+_*P+b*O+S*G,s[15]=M*v+_*A+b*z+S*V,this}multiplyScalar(t){let e=this.elements;return e[0]*=t,e[4]*=t,e[8]*=t,e[12]*=t,e[1]*=t,e[5]*=t,e[9]*=t,e[13]*=t,e[2]*=t,e[6]*=t,e[10]*=t,e[14]*=t,e[3]*=t,e[7]*=t,e[11]*=t,e[15]*=t,this}determinant(){let t=this.elements,e=t[0],n=t[4],i=t[8],s=t[12],o=t[1],a=t[5],u=t[9],l=t[13],c=t[2],h=t[6],f=t[10],d=t[14],x=t[3],g=t[7],p=t[11],m=t[15],M=u*d-l*f,_=a*d-l*h,b=a*f-u*h,S=o*d-l*c,E=o*f-u*c,I=o*h-a*c;return e*(g*M-p*_+m*b)-n*(x*M-p*S+m*E)+i*(x*_-g*S+m*I)-s*(x*b-g*E+p*I)}determinantAffine(){let t=this.elements,e=t[0],n=t[4],i=t[8],s=t[1],o=t[5],a=t[9],u=t[2],l=t[6],c=t[10];return e*(o*c-a*l)-n*(s*c-a*u)+i*(s*l-o*u)}transpose(){let t=this.elements,e;return e=t[1],t[1]=t[4],t[4]=e,e=t[2],t[2]=t[8],t[8]=e,e=t[6],t[6]=t[9],t[9]=e,e=t[3],t[3]=t[12],t[12]=e,e=t[7],t[7]=t[13],t[13]=e,e=t[11],t[11]=t[14],t[14]=e,this}setPosition(t,e,n){let i=this.elements;return t.isVector3?(i[12]=t.x,i[13]=t.y,i[14]=t.z):(i[12]=t,i[13]=e,i[14]=n),this}invert(){let t=this.elements,e=t[0],n=t[1],i=t[2],s=t[3],o=t[4],a=t[5],u=t[6],l=t[7],c=t[8],h=t[9],f=t[10],d=t[11],x=t[12],g=t[13],p=t[14],m=t[15],M=e*a-n*o,_=e*u-i*o,b=e*l-s*o,S=n*u-i*a,E=n*l-s*a,I=i*l-s*u,R=c*g-h*x,v=c*p-f*x,w=c*m-d*x,T=h*p-f*g,P=h*m-d*g,A=f*m-d*p,C=M*A-_*P+b*T+S*w-E*v+I*R;if(C===0)return this.set(0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0);let L=1/C;return t[0]=(a*A-u*P+l*T)*L,t[1]=(i*P-n*A-s*T)*L,t[2]=(g*I-p*E+m*S)*L,t[3]=(f*E-h*I-d*S)*L,t[4]=(u*w-o*A-l*v)*L,t[5]=(e*A-i*w+s*v)*L,t[6]=(p*b-x*I-m*_)*L,t[7]=(c*I-f*b+d*_)*L,t[8]=(o*P-a*w+l*R)*L,t[9]=(n*w-e*P-s*R)*L,t[10]=(x*E-g*b+m*M)*L,t[11]=(h*b-c*E-d*M)*L,t[12]=(a*v-o*T-u*R)*L,t[13]=(e*T-n*v+i*R)*L,t[14]=(g*_-x*S-p*M)*L,t[15]=(c*S-h*_+f*M)*L,this}scale(t){let e=this.elements,n=t.x,i=t.y,s=t.z;return e[0]*=n,e[4]*=i,e[8]*=s,e[1]*=n,e[5]*=i,e[9]*=s,e[2]*=n,e[6]*=i,e[10]*=s,e[3]*=n,e[7]*=i,e[11]*=s,this}getMaxScaleOnAxis(){let t=this.elements,e=t[0]*t[0]+t[1]*t[1]+t[2]*t[2],n=t[4]*t[4]+t[5]*t[5]+t[6]*t[6],i=t[8]*t[8]+t[9]*t[9]+t[10]*t[10];return Math.sqrt(Math.max(e,n,i))}makeTranslation(t,e,n){return t.isVector3?this.set(1,0,0,t.x,0,1,0,t.y,0,0,1,t.z,0,0,0,1):this.set(1,0,0,t,0,1,0,e,0,0,1,n,0,0,0,1),this}makeRotationX(t){let e=Math.cos(t),n=Math.sin(t);return this.set(1,0,0,0,0,e,-n,0,0,n,e,0,0,0,0,1),this}makeRotationY(t){let e=Math.cos(t),n=Math.sin(t);return this.set(e,0,n,0,0,1,0,0,-n,0,e,0,0,0,0,1),this}makeRotationZ(t){let e=Math.cos(t),n=Math.sin(t);return this.set(e,-n,0,0,n,e,0,0,0,0,1,0,0,0,0,1),this}makeRotationAxis(t,e){let n=Math.cos(e),i=Math.sin(e),s=1-n,o=t.x,a=t.y,u=t.z,l=s*o,c=s*a;return this.set(l*o+n,l*a-i*u,l*u+i*a,0,l*a+i*u,c*a+n,c*u-i*o,0,l*u-i*a,c*u+i*o,s*u*u+n,0,0,0,0,1),this}makeScale(t,e,n){return this.set(t,0,0,0,0,e,0,0,0,0,n,0,0,0,0,1),this}makeShear(t,e,n,i,s,o){return this.set(1,n,s,0,t,1,o,0,e,i,1,0,0,0,0,1),this}compose(t,e,n){let i=this.elements,s=e._x,o=e._y,a=e._z,u=e._w,l=s+s,c=o+o,h=a+a,f=s*l,d=s*c,x=s*h,g=o*c,p=o*h,m=a*h,M=u*l,_=u*c,b=u*h,S=n.x,E=n.y,I=n.z;return i[0]=(1-(g+m))*S,i[1]=(d+b)*S,i[2]=(x-_)*S,i[3]=0,i[4]=(d-b)*E,i[5]=(1-(f+m))*E,i[6]=(p+M)*E,i[7]=0,i[8]=(x+_)*I,i[9]=(p-M)*I,i[10]=(1-(f+g))*I,i[11]=0,i[12]=t.x,i[13]=t.y,i[14]=t.z,i[15]=1,this}decompose(t,e,n){let i=this.elements;t.x=i[12],t.y=i[13],t.z=i[14];let s=this.determinantAffine();if(s===0)return n.set(1,1,1),e.identity(),this;let o=Ke.set(i[0],i[1],i[2]).length(),a=Ke.set(i[4],i[5],i[6]).length(),u=Ke.set(i[8],i[9],i[10]).length();s<0&&(o=-o),ne.copy(this);let l=1/o,c=1/a,h=1/u;return ne.elements[0]*=l,ne.elements[1]*=l,ne.elements[2]*=l,ne.elements[4]*=c,ne.elements[5]*=c,ne.elements[6]*=c,ne.elements[8]*=h,ne.elements[9]*=h,ne.elements[10]*=h,e.setFromRotationMatrix(ne),n.x=o,n.y=a,n.z=u,this}makePerspective(t,e,n,i,s,o,a=wn,u=!1){let l=this.elements,c=2*s/(e-t),h=2*s/(n-i),f=(e+t)/(e-t),d=(n+i)/(n-i),x,g;if(u)x=s/(o-s),g=o*s/(o-s);else if(a===wn)x=-(o+s)/(o-s),g=-2*o*s/(o-s);else if(a===Mr)x=-o/(o-s),g=-o*s/(o-s);else throw new Error("THREE.Matrix4.makePerspective(): Invalid coordinate system: "+a);return l[0]=c,l[4]=0,l[8]=f,l[12]=0,l[1]=0,l[5]=h,l[9]=d,l[13]=0,l[2]=0,l[6]=0,l[10]=x,l[14]=g,l[3]=0,l[7]=0,l[11]=-1,l[15]=0,this}makeOrthographic(t,e,n,i,s,o,a=wn,u=!1){let l=this.elements,c=2/(e-t),h=2/(n-i),f=-(e+t)/(e-t),d=-(n+i)/(n-i),x,g;if(u)x=1/(o-s),g=o/(o-s);else if(a===wn)x=-2/(o-s),g=-(o+s)/(o-s);else if(a===Mr)x=-1/(o-s),g=-s/(o-s);else throw new Error("THREE.Matrix4.makeOrthographic(): Invalid coordinate system: "+a);return l[0]=c,l[4]=0,l[8]=0,l[12]=f,l[1]=0,l[5]=h,l[9]=0,l[13]=d,l[2]=0,l[6]=0,l[10]=x,l[14]=g,l[3]=0,l[7]=0,l[11]=0,l[15]=1,this}equals(t){let e=this.elements,n=t.elements;for(let i=0;i<16;i++)if(e[i]!==n[i])return!1;return!0}fromArray(t,e=0){for(let n=0;n<16;n++)this.elements[n]=t[n+e];return this}toArray(t=[],e=0){let n=this.elements;return t[e]=n[0],t[e+1]=n[1],t[e+2]=n[2],t[e+3]=n[3],t[e+4]=n[4],t[e+5]=n[5],t[e+6]=n[6],t[e+7]=n[7],t[e+8]=n[8],t[e+9]=n[9],t[e+10]=n[10],t[e+11]=n[11],t[e+12]=n[12],t[e+13]=n[13],t[e+14]=n[14],t[e+15]=n[15],t}};Si.prototype.isMatrix4=!0;var Bt=Si,Ke=new k,ne=new Bt,Ra=new k(0,0,0),Ca=new k(1,1,1),Se=new k,Yn=new k,Yt=new k,bs=new Bt,vs=new Zt,oe=class r{constructor(t=0,e=0,n=0,i=r.DEFAULT_ORDER){this.isEuler=!0,this._x=t,this._y=e,this._z=n,this._order=i}get x(){return this._x}set x(t){this._x=t,this._onChangeCallback()}get y(){return this._y}set y(t){this._y=t,this._onChangeCallback()}get z(){return this._z}set z(t){this._z=t,this._onChangeCallback()}get order(){return this._order}set order(t){this._order=t,this._onChangeCallback()}set(t,e,n,i=this._order){return this._x=t,this._y=e,this._z=n,this._order=i,this._onChangeCallback(),this}clone(){return new this.constructor(this._x,this._y,this._z,this._order)}copy(t){return this._x=t._x,this._y=t._y,this._z=t._z,this._order=t._order,this._onChangeCallback(),this}setFromRotationMatrix(t,e=this._order,n=!0){let i=t.elements,s=i[0],o=i[4],a=i[8],u=i[1],l=i[5],c=i[9],h=i[2],f=i[6],d=i[10];switch(e){case"XYZ":this._y=Math.asin(pt(a,-1,1)),Math.abs(a)<.9999999?(this._x=Math.atan2(-c,d),this._z=Math.atan2(-o,s)):(this._x=Math.atan2(f,l),this._z=0);break;case"YXZ":this._x=Math.asin(-pt(c,-1,1)),Math.abs(c)<.9999999?(this._y=Math.atan2(a,d),this._z=Math.atan2(u,l)):(this._y=Math.atan2(-h,s),this._z=0);break;case"ZXY":this._x=Math.asin(pt(f,-1,1)),Math.abs(f)<.9999999?(this._y=Math.atan2(-h,d),this._z=Math.atan2(-o,l)):(this._y=0,this._z=Math.atan2(u,s));break;case"ZYX":this._y=Math.asin(-pt(h,-1,1)),Math.abs(h)<.9999999?(this._x=Math.atan2(f,d),this._z=Math.atan2(u,s)):(this._x=0,this._z=Math.atan2(-o,l));break;case"YZX":this._z=Math.asin(pt(u,-1,1)),Math.abs(u)<.9999999?(this._x=Math.atan2(-c,l),this._y=Math.atan2(-h,s)):(this._x=0,this._y=Math.atan2(a,d));break;case"XZY":this._z=Math.asin(-pt(o,-1,1)),Math.abs(o)<.9999999?(this._x=Math.atan2(f,l),this._y=Math.atan2(a,s)):(this._x=Math.atan2(-c,d),this._y=0);break;default:Tt("Euler: .setFromRotationMatrix() encountered an unknown order: "+e)}return this._order=e,n===!0&&this._onChangeCallback(),this}setFromQuaternion(t,e,n){return bs.makeRotationFromQuaternion(t),this.setFromRotationMatrix(bs,e,n)}setFromVector3(t,e=this._order){return this.set(t.x,t.y,t.z,e)}reorder(t){return vs.setFromEuler(this),this.setFromQuaternion(vs,t)}equals(t){return t._x===this._x&&t._y===this._y&&t._z===this._z&&t._order===this._order}fromArray(t){return this._x=t[0],this._y=t[1],this._z=t[2],t[3]!==void 0&&(this._order=t[3]),this._onChangeCallback(),this}toArray(t=[],e=0){return t[e]=this._x,t[e+1]=this._y,t[e+2]=this._z,t[e+3]=this._order,t}_onChange(t){return this._onChangeCallback=t,this}_onChangeCallback(){}*[Symbol.iterator](){yield this._x,yield this._y,yield this._z,yield this._order}};oe.DEFAULT_ORDER="XYZ";var ui=class{constructor(){this.mask=1}set(t){this.mask=(1<<t|0)>>>0}enable(t){this.mask|=1<<t|0}enableAll(){this.mask=-1}toggle(t){this.mask^=1<<t|0}disable(t){this.mask&=~(1<<t|0)}disableAll(){this.mask=0}test(t){return(this.mask&t.mask)!==0}isEnabled(t){return(this.mask&(1<<t|0))!==0}},Ia=0,Ss=new k,Ze=new Zt,fe=new Bt,Kn=new k,Mn=new k,Pa=new k,La=new Zt,ws=new k(1,0,0),Es=new k(0,1,0),Ts=new k(0,0,1),As={type:"added"},Na={type:"removed"},Je={type:"childadded",child:null},$i={type:"childremoved",child:null},Ue=class r extends Ae{constructor(){super(),this.isObject3D=!0,Object.defineProperty(this,"id",{value:Ia++}),this.uuid=Dn(),this.name="",this.type="Object3D",this.parent=null,this.children=[],this.up=r.DEFAULT_UP.clone();let t=new k,e=new oe,n=new Zt,i=new k(1,1,1);function s(){n.setFromEuler(e,!1)}function o(){e.setFromQuaternion(n,void 0,!1)}e._onChange(s),n._onChange(o),Object.defineProperties(this,{position:{configurable:!0,enumerable:!0,value:t},rotation:{configurable:!0,enumerable:!0,value:e},quaternion:{configurable:!0,enumerable:!0,value:n},scale:{configurable:!0,enumerable:!0,value:i},modelViewMatrix:{value:new Bt},normalMatrix:{value:new ot}}),this.matrix=new Bt,this.matrixWorld=new Bt,this.matrixAutoUpdate=r.DEFAULT_MATRIX_AUTO_UPDATE,this.matrixWorldAutoUpdate=r.DEFAULT_MATRIX_WORLD_AUTO_UPDATE,this.matrixWorldNeedsUpdate=!1,this.layers=new ui,this.visible=!0,this.castShadow=!1,this.receiveShadow=!1,this.frustumCulled=!0,this.renderOrder=0,this.animations=[],this.customDepthMaterial=void 0,this.customDistanceMaterial=void 0,this.static=!1,this.userData={},this.pivot=null}onBeforeShadow(){}onAfterShadow(){}onBeforeRender(){}onAfterRender(){}applyMatrix4(t){this.matrixAutoUpdate&&this.updateMatrix(),this.matrix.premultiply(t),this.matrix.decompose(this.position,this.quaternion,this.scale),this.pivot!==null&&this.position.copy(this.pivot).applyMatrix4(this.matrix).sub(this.pivot)}applyQuaternion(t){return this.quaternion.premultiply(t),this}setRotationFromAxisAngle(t,e){this.quaternion.setFromAxisAngle(t,e)}setRotationFromEuler(t){this.quaternion.setFromEuler(t,!0)}setRotationFromMatrix(t){this.quaternion.setFromRotationMatrix(t)}setRotationFromQuaternion(t){this.quaternion.copy(t)}rotateOnAxis(t,e){return Ze.setFromAxisAngle(t,e),this.quaternion.multiply(Ze),this}rotateOnWorldAxis(t,e){return Ze.setFromAxisAngle(t,e),this.quaternion.premultiply(Ze),this}rotateX(t){return this.rotateOnAxis(ws,t)}rotateY(t){return this.rotateOnAxis(Es,t)}rotateZ(t){return this.rotateOnAxis(Ts,t)}translateOnAxis(t,e){return Ss.copy(t).applyQuaternion(this.quaternion),this.position.add(Ss.multiplyScalar(e)),this}translateX(t){return this.translateOnAxis(ws,t)}translateY(t){return this.translateOnAxis(Es,t)}translateZ(t){return this.translateOnAxis(Ts,t)}localToWorld(t){return this.updateWorldMatrix(!0,!1),t.applyMatrix4(this.matrixWorld)}worldToLocal(t){return this.updateWorldMatrix(!0,!1),t.applyMatrix4(fe.copy(this.matrixWorld).invert())}lookAt(t,e,n){t.isVector3?Kn.copy(t):Kn.set(t,e,n);let i=this.parent;this.updateWorldMatrix(!0,!1),Mn.setFromMatrixPosition(this.matrixWorld),this.isCamera||this.isLight?fe.lookAt(Mn,Kn,this.up):fe.lookAt(Kn,Mn,this.up),this.quaternion.setFromRotationMatrix(fe),i&&(fe.extractRotation(i.matrixWorld),Ze.setFromRotationMatrix(fe),this.quaternion.premultiply(Ze.invert()))}add(t){if(arguments.length>1){for(let e=0;e<arguments.length;e++)this.add(arguments[e]);return this}return t===this?(St("Object3D.add: object can't be added as a child of itself.",t),this):(t&&t.isObject3D?(t.removeFromParent(),t.parent=this,this.children.push(t),t.dispatchEvent(As),Je.child=t,this.dispatchEvent(Je),Je.child=null):St("Object3D.add: object not an instance of THREE.Object3D.",t),this)}remove(t){if(arguments.length>1){for(let n=0;n<arguments.length;n++)this.remove(arguments[n]);return this}let e=this.children.indexOf(t);return e!==-1&&(t.parent=null,this.children.splice(e,1),t.dispatchEvent(Na),$i.child=t,this.dispatchEvent($i),$i.child=null),this}removeFromParent(){let t=this.parent;return t!==null&&t.remove(this),this}clear(){return this.remove(...this.children)}attach(t){return this.updateWorldMatrix(!0,!1),fe.copy(this.matrixWorld).invert(),t.parent!==null&&(t.parent.updateWorldMatrix(!0,!1),fe.multiply(t.parent.matrixWorld)),t.applyMatrix4(fe),t.removeFromParent(),t.parent=this,this.children.push(t),t.updateWorldMatrix(!1,!0),t.dispatchEvent(As),Je.child=t,this.dispatchEvent(Je),Je.child=null,this}getObjectById(t){return this.getObjectByProperty("id",t)}getObjectByName(t){return this.getObjectByProperty("name",t)}getObjectByProperty(t,e){if(this[t]===e)return this;for(let n=0,i=this.children.length;n<i;n++){let o=this.children[n].getObjectByProperty(t,e);if(o!==void 0)return o}}getObjectsByProperty(t,e,n=[]){this[t]===e&&n.push(this);let i=this.children;for(let s=0,o=i.length;s<o;s++)i[s].getObjectsByProperty(t,e,n);return n}getWorldPosition(t){return this.updateWorldMatrix(!0,!1),t.setFromMatrixPosition(this.matrixWorld)}getWorldQuaternion(t){return this.updateWorldMatrix(!0,!1),this.matrixWorld.decompose(Mn,t,Pa),t}getWorldScale(t){return this.updateWorldMatrix(!0,!1),this.matrixWorld.decompose(Mn,La,t),t}getWorldDirection(t){this.updateWorldMatrix(!0,!1);let e=this.matrixWorld.elements;return t.set(e[8],e[9],e[10]).normalize()}raycast(){}intersectsFrustum(){return!0}traverse(t){t(this);let e=this.children;for(let n=0,i=e.length;n<i;n++)e[n].traverse(t)}traverseVisible(t){if(this.visible===!1)return;t(this);let e=this.children;for(let n=0,i=e.length;n<i;n++)e[n].traverseVisible(t)}traverseAncestors(t){let e=this.parent;e!==null&&(t(e),e.traverseAncestors(t))}updateMatrix(){this.matrix.compose(this.position,this.quaternion,this.scale);let t=this.pivot;if(t!==null){let e=t.x,n=t.y,i=t.z,s=this.matrix.elements;s[12]+=e-s[0]*e-s[4]*n-s[8]*i,s[13]+=n-s[1]*e-s[5]*n-s[9]*i,s[14]+=i-s[2]*e-s[6]*n-s[10]*i}this.matrixWorldNeedsUpdate=!0}updateMatrixWorld(t){this.matrixAutoUpdate&&this.updateMatrix(),(this.matrixWorldNeedsUpdate||t)&&(this.matrixWorldAutoUpdate===!0&&(this.parent===null?this.matrixWorld.copy(this.matrix):this.matrixWorld.multiplyMatrices(this.parent.matrixWorld,this.matrix)),this.matrixWorldNeedsUpdate=!1,t=!0);let e=this.children;for(let n=0,i=e.length;n<i;n++)e[n].updateMatrixWorld(t)}updateWorldMatrix(t,e,n=!1){let i=this.parent;if(t===!0&&i!==null&&i.updateWorldMatrix(!0,!1),this.matrixAutoUpdate&&this.updateMatrix(),(this.matrixWorldNeedsUpdate||n)&&(this.matrixWorldAutoUpdate===!0&&(this.parent===null?this.matrixWorld.copy(this.matrix):this.matrixWorld.multiplyMatrices(this.parent.matrixWorld,this.matrix)),this.matrixWorldNeedsUpdate=!1,n=!0),e===!0){let s=this.children;for(let o=0,a=s.length;o<a;o++)s[o].updateWorldMatrix(!1,!0,n)}}toJSON(t){let e=t===void 0||typeof t=="string",n={};e&&(t={geometries:{},materials:{},textures:{},images:{},shapes:{},skeletons:{},animations:{},nodes:{}},n.metadata={version:4.7,type:"Object",generator:"Object3D.toJSON"});let i={};i.uuid=this.uuid,i.type=this.type,i.name=this.name,i.castShadow=this.castShadow,i.receiveShadow=this.receiveShadow,i.visible=this.visible,i.frustumCulled=this.frustumCulled,i.renderOrder=this.renderOrder,i.static=this.static,i.matrixAutoUpdate=this.matrixAutoUpdate,Object.keys(this.userData).length>0&&(i.userData=this.userData),i.layers=this.layers.mask,i.matrix=this.matrix.toArray(),i.up=this.up.toArray(),this.pivot!==null&&(i.pivot=this.pivot.toArray()),this.morphTargetDictionary!==void 0&&(i.morphTargetDictionary=Object.assign({},this.morphTargetDictionary)),this.morphTargetInfluences!==void 0&&(i.morphTargetInfluences=this.morphTargetInfluences.slice()),this.isInstancedMesh&&(i.type="InstancedMesh",i.count=this.count,i.instanceMatrix=this.instanceMatrix.toJSON(),this.instanceColor!==null&&(i.instanceColor=this.instanceColor.toJSON())),this.isBatchedMesh&&(i.type="BatchedMesh",i.perObjectFrustumCulled=this.perObjectFrustumCulled,i.sortObjects=this.sortObjects,i.drawRanges=this._drawRanges,i.reservedRanges=this._reservedRanges,i.geometryInfo=this._geometryInfo.map(a=>({...a,boundingBox:a.boundingBox?a.boundingBox.toJSON():void 0,boundingSphere:a.boundingSphere?a.boundingSphere.toJSON():void 0})),i.instanceInfo=this._instanceInfo.map(a=>({...a})),i.availableInstanceIds=this._availableInstanceIds.slice(),i.availableGeometryIds=this._availableGeometryIds.slice(),i.nextIndexStart=this._nextIndexStart,i.nextVertexStart=this._nextVertexStart,i.geometryCount=this._geometryCount,i.maxInstanceCount=this._maxInstanceCount,i.maxVertexCount=this._maxVertexCount,i.maxIndexCount=this._maxIndexCount,i.geometryInitialized=this._geometryInitialized,i.matricesTexture=this._matricesTexture.toJSON(t),i.indirectTexture=this._indirectTexture.toJSON(t),this._colorsTexture!==null&&(i.colorsTexture=this._colorsTexture.toJSON(t)),this.boundingSphere!==null&&(i.boundingSphere=this.boundingSphere.toJSON()),this.boundingBox!==null&&(i.boundingBox=this.boundingBox.toJSON()));function s(a,u){return a[u.uuid]===void 0&&(a[u.uuid]=u.toJSON(t)),u.uuid}if(this.isScene)this.background&&(this.background.isColor?i.background=this.background.toJSON():this.background.isTexture&&(i.background=this.background.toJSON(t).uuid)),this.environment&&this.environment.isTexture&&this.environment.isRenderTargetTexture!==!0&&(i.environment=this.environment.toJSON(t).uuid);else if(this.isMesh||this.isLine||this.isPoints){i.geometry=s(t.geometries,this.geometry);let a=this.geometry.parameters;if(a!==void 0&&a.shapes!==void 0){let u=a.shapes;if(Array.isArray(u))for(let l=0,c=u.length;l<c;l++){let h=u[l];s(t.shapes,h)}else s(t.shapes,u)}}if(this.isSkinnedMesh&&(i.bindMode=this.bindMode,i.bindMatrix=this.bindMatrix.toArray(),this.skeleton!==void 0&&(s(t.skeletons,this.skeleton),i.skeleton=this.skeleton.uuid)),this.material!==void 0)if(Array.isArray(this.material)){let a=[];for(let u=0,l=this.material.length;u<l;u++)a.push(s(t.materials,this.material[u]));i.material=a}else i.material=s(t.materials,this.material);if(this.children.length>0){i.children=[];for(let a=0;a<this.children.length;a++)i.children.push(this.children[a].toJSON(t).object)}if(this.animations.length>0){i.animations=[];for(let a=0;a<this.animations.length;a++){let u=this.animations[a];i.animations.push(s(t.animations,u))}}if(e){let a=o(t.geometries),u=o(t.materials),l=o(t.textures),c=o(t.images),h=o(t.shapes),f=o(t.skeletons),d=o(t.animations),x=o(t.nodes);a.length>0&&(n.geometries=a),u.length>0&&(n.materials=u),l.length>0&&(n.textures=l),c.length>0&&(n.images=c),h.length>0&&(n.shapes=h),f.length>0&&(n.skeletons=f),d.length>0&&(n.animations=d),x.length>0&&(n.nodes=x)}return n.object=i,n;function o(a){let u=[];for(let l in a){let c=a[l];delete c.metadata,u.push(c)}return u}}clone(t){return new this.constructor().copy(this,t)}copy(t,e=!0){if(this.name=t.name,this.up.copy(t.up),this.position.copy(t.position),this.rotation.order=t.rotation.order,this.quaternion.copy(t.quaternion),this.scale.copy(t.scale),this.pivot=t.pivot!==null?t.pivot.clone():null,this.matrix.copy(t.matrix),this.matrixWorld.copy(t.matrixWorld),this.matrixAutoUpdate=t.matrixAutoUpdate,this.matrixWorldAutoUpdate=t.matrixWorldAutoUpdate,this.matrixWorldNeedsUpdate=t.matrixWorldNeedsUpdate,this.layers.mask=t.layers.mask,this.visible=t.visible,this.castShadow=t.castShadow,this.receiveShadow=t.receiveShadow,this.frustumCulled=t.frustumCulled,this.renderOrder=t.renderOrder,this.static=t.static,this.animations=t.animations.slice(),this.userData=JSON.parse(JSON.stringify(t.userData)),e===!0)for(let n=0;n<t.children.length;n++){let i=t.children[n];this.add(i.clone())}return this}dispose(){this.dispatchEvent({type:"dispose"})}};Ue.DEFAULT_UP=new k(0,1,0);Ue.DEFAULT_MATRIX_AUTO_UPDATE=!0;Ue.DEFAULT_MATRIX_WORLD_AUTO_UPDATE=!0;var Zs={aliceblue:15792383,antiquewhite:16444375,aqua:65535,aquamarine:8388564,azure:15794175,beige:16119260,bisque:16770244,black:0,blanchedalmond:16772045,blue:255,blueviolet:9055202,brown:10824234,burlywood:14596231,cadetblue:6266528,chartreuse:8388352,chocolate:13789470,coral:16744272,cornflowerblue:6591981,cornsilk:16775388,crimson:14423100,cyan:65535,darkblue:139,darkcyan:35723,darkgoldenrod:12092939,darkgray:11119017,darkgreen:25600,darkgrey:11119017,darkkhaki:12433259,darkmagenta:9109643,darkolivegreen:5597999,darkorange:16747520,darkorchid:10040012,darkred:9109504,darksalmon:15308410,darkseagreen:9419919,darkslateblue:4734347,darkslategray:3100495,darkslategrey:3100495,darkturquoise:52945,darkviolet:9699539,deeppink:16716947,deepskyblue:49151,dimgray:6908265,dimgrey:6908265,dodgerblue:2003199,firebrick:11674146,floralwhite:16775920,forestgreen:2263842,fuchsia:16711935,gainsboro:14474460,ghostwhite:16316671,gold:16766720,goldenrod:14329120,gray:8421504,green:32768,greenyellow:11403055,grey:8421504,honeydew:15794160,hotpink:16738740,indianred:13458524,indigo:4915330,ivory:16777200,khaki:15787660,lavender:15132410,lavenderblush:16773365,lawngreen:8190976,lemonchiffon:16775885,lightblue:11393254,lightcoral:15761536,lightcyan:14745599,lightgoldenrodyellow:16448210,lightgray:13882323,lightgreen:9498256,lightgrey:13882323,lightpink:16758465,lightsalmon:16752762,lightseagreen:2142890,lightskyblue:8900346,lightslategray:7833753,lightslategrey:7833753,lightsteelblue:11584734,lightyellow:16777184,lime:65280,limegreen:3329330,linen:16445670,magenta:16711935,maroon:8388608,mediumaquamarine:6737322,mediumblue:205,mediumorchid:12211667,mediumpurple:9662683,mediumseagreen:3978097,mediumslateblue:8087790,mediumspringgreen:64154,mediumturquoise:4772300,mediumvioletred:13047173,midnightblue:1644912,mintcream:16121850,mistyrose:16770273,moccasin:16770229,navajowhite:16768685,navy:128,oldlace:16643558,olive:8421376,olivedrab:7048739,orange:16753920,orangered:16729344,orchid:14315734,palegoldenrod:15657130,palegreen:10025880,paleturquoise:11529966,palevioletred:14381203,papayawhip:16773077,peachpuff:16767673,peru:13468991,pink:16761035,plum:14524637,powderblue:11591910,purple:8388736,rebeccapurple:6697881,red:16711680,rosybrown:12357519,royalblue:4286945,saddlebrown:9127187,salmon:16416882,sandybrown:16032864,seagreen:3050327,seashell:16774638,sienna:10506797,silver:12632256,skyblue:8900331,slateblue:6970061,slategray:7372944,slategrey:7372944,snow:16775930,springgreen:65407,steelblue:4620980,tan:13808780,teal:32896,thistle:14204888,tomato:16737095,turquoise:4251856,violet:15631086,wheat:16113331,white:16777215,whitesmoke:16119285,yellow:16776960,yellowgreen:10145074},we={h:0,s:0,l:0},Zn={h:0,s:0,l:0};function Qi(r,t,e){return e<0&&(e+=1),e>1&&(e-=1),e<1/6?r+(t-r)*6*e:e<1/2?t:e<2/3?r+(t-r)*6*(2/3-e):r}var xt=class{constructor(t,e,n){return this.isColor=!0,this.r=1,this.g=1,this.b=1,this.set(t,e,n)}set(t,e,n){if(e===void 0&&n===void 0){let i=t;i&&i.isColor?this.copy(i):typeof i=="number"?this.setHex(i):typeof i=="string"&&this.setStyle(i)}else this.setRGB(t,e,n);return this}setScalar(t){return this.r=t,this.g=t,this.b=t,this}setHex(t,e=Gt){return t=Math.floor(t),this.r=(t>>16&255)/255,this.g=(t>>8&255)/255,this.b=(t&255)/255,Qt.colorSpaceToWorking(this,e),this}setRGB(t,e,n,i=Qt.workingColorSpace){return this.r=t,this.g=e,this.b=n,Qt.colorSpaceToWorking(this,i),this}setHSL(t,e,n,i=Qt.workingColorSpace){if(t=va(t,1),e=pt(e,0,1),n=pt(n,0,1),e===0)this.r=this.g=this.b=n;else{let s=n<=.5?n*(1+e):n+e-n*e,o=2*n-s;this.r=Qi(o,s,t+1/3),this.g=Qi(o,s,t),this.b=Qi(o,s,t-1/3)}return Qt.colorSpaceToWorking(this,i),this}setStyle(t,e=Gt){function n(s){s!==void 0&&parseFloat(s)<1&&Tt("Color: Alpha component of "+t+" will be ignored.")}let i;if(i=/^(\w+)\(([^\)]*)\)/.exec(t)){let s,o=i[1],a=i[2];switch(o){case"rgb":case"rgba":if(s=/^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*(\d+(?:\.\d+)?|\.\d+)\s*)?$/.exec(a))return n(s[4]),this.setRGB(Math.min(255,parseInt(s[1],10))/255,Math.min(255,parseInt(s[2],10))/255,Math.min(255,parseInt(s[3],10))/255,e);if(s=/^\s*(\d+(?:\.\d+)?|\.\d+)\%\s*,\s*(\d+(?:\.\d+)?|\.\d+)\%\s*,\s*(\d+(?:\.\d+)?|\.\d+)\%\s*(?:,\s*(\d+(?:\.\d+)?|\.\d+)\s*)?$/.exec(a))return n(s[4]),this.setRGB(Math.min(100,parseFloat(s[1]))/100,Math.min(100,parseFloat(s[2]))/100,Math.min(100,parseFloat(s[3]))/100,e);break;case"hsl":case"hsla":if(s=/^\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*,\s*(\d+(?:\.\d+)?|\.\d+)\%\s*,\s*(\d+(?:\.\d+)?|\.\d+)\%\s*(?:,\s*(\d+(?:\.\d+)?|\.\d+)\s*)?$/.exec(a))return n(s[4]),this.setHSL(parseFloat(s[1])/360,parseFloat(s[2])/100,parseFloat(s[3])/100,e);break;default:Tt("Color: Unknown color model "+t)}}else if(i=/^\#([A-Fa-f\d]+)$/.exec(t)){let s=i[1],o=s.length;if(o===3)return this.setRGB(parseInt(s.charAt(0),16)/15,parseInt(s.charAt(1),16)/15,parseInt(s.charAt(2),16)/15,e);if(o===6)return this.setHex(parseInt(s,16),e);Tt("Color: Invalid hex color "+t)}else if(t&&t.length>0)return this.setColorName(t,e);return this}setColorName(t,e=Gt){let n=Zs[t.toLowerCase()];return n!==void 0?this.setHex(n,e):Tt("Color: Unknown color "+t),this}clone(){return new this.constructor(this.r,this.g,this.b)}copy(t){return this.r=t.r,this.g=t.g,this.b=t.b,this}copySRGBToLinear(t){return this.r=pe(t.r),this.g=pe(t.g),this.b=pe(t.b),this}copyLinearToSRGB(t){return this.r=nn(t.r),this.g=nn(t.g),this.b=nn(t.b),this}convertSRGBToLinear(){return this.copySRGBToLinear(this),this}convertLinearToSRGB(){return this.copyLinearToSRGB(this),this}getHex(t=Gt){return Qt.workingToColorSpace(zt.copy(this),t),Math.round(pt(zt.r*255,0,255))*65536+Math.round(pt(zt.g*255,0,255))*256+Math.round(pt(zt.b*255,0,255))}getHexString(t=Gt){return("000000"+this.getHex(t).toString(16)).slice(-6)}getHSL(t,e=Qt.workingColorSpace){Qt.workingToColorSpace(zt.copy(this),e);let n=zt.r,i=zt.g,s=zt.b,o=Math.max(n,i,s),a=Math.min(n,i,s),u,l,c=(a+o)/2;if(a===o)u=0,l=0;else{let h=o-a;switch(l=c<=.5?h/(o+a):h/(2-o-a),o){case n:u=(i-s)/h+(i<s?6:0);break;case i:u=(s-n)/h+2;break;case s:u=(n-i)/h+4;break}u/=6}return t.h=u,t.s=l,t.l=c,t}getRGB(t,e=Qt.workingColorSpace){return Qt.workingToColorSpace(zt.copy(this),e),t.r=zt.r,t.g=zt.g,t.b=zt.b,t}getStyle(t=Gt){Qt.workingToColorSpace(zt.copy(this),t);let e=zt.r,n=zt.g,i=zt.b;return t!==Gt?`color(${t} ${e.toFixed(3)} ${n.toFixed(3)} ${i.toFixed(3)})`:`rgb(${Math.round(e*255)},${Math.round(n*255)},${Math.round(i*255)})`}offsetHSL(t,e,n){return this.getHSL(we),this.setHSL(we.h+t,we.s+e,we.l+n)}add(t){return this.r+=t.r,this.g+=t.g,this.b+=t.b,this}addColors(t,e){return this.r=t.r+e.r,this.g=t.g+e.g,this.b=t.b+e.b,this}addScalar(t){return this.r+=t,this.g+=t,this.b+=t,this}sub(t){return this.r=Math.max(0,this.r-t.r),this.g=Math.max(0,this.g-t.g),this.b=Math.max(0,this.b-t.b),this}multiply(t){return this.r*=t.r,this.g*=t.g,this.b*=t.b,this}multiplyScalar(t){return this.r*=t,this.g*=t,this.b*=t,this}lerp(t,e){return this.r+=(t.r-this.r)*e,this.g+=(t.g-this.g)*e,this.b+=(t.b-this.b)*e,this}lerpColors(t,e,n){return this.r=t.r+(e.r-t.r)*n,this.g=t.g+(e.g-t.g)*n,this.b=t.b+(e.b-t.b)*n,this}lerpHSL(t,e){this.getHSL(we),t.getHSL(Zn);let n=Yi(we.h,Zn.h,e),i=Yi(we.s,Zn.s,e),s=Yi(we.l,Zn.l,e);return this.setHSL(n,i,s),this}setFromVector3(t){return this.r=t.x,this.g=t.y,this.b=t.z,this}applyMatrix3(t){let e=this.r,n=this.g,i=this.b,s=t.elements;return this.r=s[0]*e+s[3]*n+s[6]*i,this.g=s[1]*e+s[4]*n+s[7]*i,this.b=s[2]*e+s[5]*n+s[8]*i,this}equals(t){return t.r===this.r&&t.g===this.g&&t.b===this.b}fromArray(t,e=0){return this.r=t[e],this.g=t[e+1],this.b=t[e+2],this}toArray(t=[],e=0){return t[e]=this.r,t[e+1]=this.g,t[e+2]=this.b,t}fromBufferAttribute(t,e){return this.r=t.getX(e),this.g=t.getY(e),this.b=t.getZ(e),this}toJSON(){return this.getHex()}*[Symbol.iterator](){yield this.r,yield this.g,yield this.b}},zt=new xt;xt.NAMES=Zs;var Re=class{constructor(t=new k(1/0,1/0,1/0),e=new k(-1/0,-1/0,-1/0)){this.isBox3=!0,this.min=t,this.max=e}set(t,e){return this.min.copy(t),this.max.copy(e),this}setFromArray(t){this.makeEmpty();for(let e=0,n=t.length;e<n;e+=3)this.expandByPoint(ie.fromArray(t,e));return this}setFromBufferAttribute(t){this.makeEmpty();for(let e=0,n=t.count;e<n;e++)this.expandByPoint(ie.fromBufferAttribute(t,e));return this}setFromPoints(t){this.makeEmpty();for(let e=0,n=t.length;e<n;e++)this.expandByPoint(t[e]);return this}setFromCenterAndSize(t,e){let n=ie.copy(e).multiplyScalar(.5);return this.min.copy(t).sub(n),this.max.copy(t).add(n),this}setFromObject(t,e=!1){return this.makeEmpty(),this.expandByObject(t,e)}clone(){return new this.constructor().copy(this)}copy(t){return this.min.copy(t.min),this.max.copy(t.max),this}makeEmpty(){return this.min.x=this.min.y=this.min.z=1/0,this.max.x=this.max.y=this.max.z=-1/0,this}isEmpty(){return this.max.x<this.min.x||this.max.y<this.min.y||this.max.z<this.min.z}getCenter(t){return this.isEmpty()?t.set(0,0,0):t.addVectors(this.min,this.max).multiplyScalar(.5)}getSize(t){return this.isEmpty()?t.set(0,0,0):t.subVectors(this.max,this.min)}expandByPoint(t){return this.min.min(t),this.max.max(t),this}expandByVector(t){return this.min.sub(t),this.max.add(t),this}expandByScalar(t){return this.min.addScalar(-t),this.max.addScalar(t),this}expandByObject(t,e=!1){t.updateWorldMatrix(!1,!1);let n=t.geometry;if(n!==void 0){let s=n.getAttribute("position");if(e===!0&&s!==void 0&&t.isInstancedMesh!==!0&&t.isBatchedMesh!==!0)for(let o=0,a=s.count;o<a;o++)t.isMesh===!0?t.getVertexPosition(o,ie):ie.fromBufferAttribute(s,o),ie.applyMatrix4(t.matrixWorld),this.expandByPoint(ie);else t.boundingBox!==void 0?(t.boundingBox===null&&t.computeBoundingBox(),Jn.copy(t.boundingBox)):(n.boundingBox===null&&n.computeBoundingBox(),Jn.copy(n.boundingBox)),Jn.applyMatrix4(t.matrixWorld),this.union(Jn)}let i=t.children;for(let s=0,o=i.length;s<o;s++)this.expandByObject(i[s],e);return this}containsPoint(t){return t.x>=this.min.x&&t.x<=this.max.x&&t.y>=this.min.y&&t.y<=this.max.y&&t.z>=this.min.z&&t.z<=this.max.z}containsBox(t){return this.min.x<=t.min.x&&t.max.x<=this.max.x&&this.min.y<=t.min.y&&t.max.y<=this.max.y&&this.min.z<=t.min.z&&t.max.z<=this.max.z}getParameter(t,e){return e.set((t.x-this.min.x)/(this.max.x-this.min.x),(t.y-this.min.y)/(this.max.y-this.min.y),(t.z-this.min.z)/(this.max.z-this.min.z))}intersectsBox(t){return t.max.x>=this.min.x&&t.min.x<=this.max.x&&t.max.y>=this.min.y&&t.min.y<=this.max.y&&t.max.z>=this.min.z&&t.min.z<=this.max.z}intersectsSphere(t){return this.clampPoint(t.center,ie),ie.distanceToSquared(t.center)<=t.radius*t.radius}intersectsPlane(t){let e,n;return t.normal.x>0?(e=t.normal.x*this.min.x,n=t.normal.x*this.max.x):(e=t.normal.x*this.max.x,n=t.normal.x*this.min.x),t.normal.y>0?(e+=t.normal.y*this.min.y,n+=t.normal.y*this.max.y):(e+=t.normal.y*this.max.y,n+=t.normal.y*this.min.y),t.normal.z>0?(e+=t.normal.z*this.min.z,n+=t.normal.z*this.max.z):(e+=t.normal.z*this.max.z,n+=t.normal.z*this.min.z),e<=-t.constant&&n>=-t.constant}intersectsTriangle(t){if(this.isEmpty())return!1;this.getCenter(yn),jn.subVectors(this.max,yn),je.subVectors(t.a,yn),$e.subVectors(t.b,yn),Qe.subVectors(t.c,yn),Ee.subVectors($e,je),Te.subVectors(Qe,$e),Fe.subVectors(je,Qe);let e=[0,-Ee.z,Ee.y,0,-Te.z,Te.y,0,-Fe.z,Fe.y,Ee.z,0,-Ee.x,Te.z,0,-Te.x,Fe.z,0,-Fe.x,-Ee.y,Ee.x,0,-Te.y,Te.x,0,-Fe.y,Fe.x,0];return!tr(e,je,$e,Qe,jn)||(e=[1,0,0,0,1,0,0,0,1],!tr(e,je,$e,Qe,jn))?!1:($n.crossVectors(Ee,Te),e=[$n.x,$n.y,$n.z],tr(e,je,$e,Qe,jn))}clampPoint(t,e){return e.copy(t).clamp(this.min,this.max)}distanceToPoint(t){return this.clampPoint(t,ie).distanceTo(t)}getBoundingSphere(t){return this.isEmpty()?t.makeEmpty():(this.getCenter(t.center),t.radius=this.getSize(ie).length()*.5),t}intersect(t){return this.min.max(t.min),this.max.min(t.max),this.isEmpty()&&this.makeEmpty(),this}union(t){return this.min.min(t.min),this.max.max(t.max),this}applyMatrix4(t){return this.isEmpty()?this:(de[0].set(this.min.x,this.min.y,this.min.z).applyMatrix4(t),de[1].set(this.min.x,this.min.y,this.max.z).applyMatrix4(t),de[2].set(this.min.x,this.max.y,this.min.z).applyMatrix4(t),de[3].set(this.min.x,this.max.y,this.max.z).applyMatrix4(t),de[4].set(this.max.x,this.min.y,this.min.z).applyMatrix4(t),de[5].set(this.max.x,this.min.y,this.max.z).applyMatrix4(t),de[6].set(this.max.x,this.max.y,this.min.z).applyMatrix4(t),de[7].set(this.max.x,this.max.y,this.max.z).applyMatrix4(t),this.setFromPoints(de),this)}translate(t){return this.min.add(t),this.max.add(t),this}equals(t){return t.min.equals(this.min)&&t.max.equals(this.max)}toJSON(){return{min:this.min.toArray(),max:this.max.toArray()}}fromJSON(t){return this.min.fromArray(t.min),this.max.fromArray(t.max),this}},de=[new k,new k,new k,new k,new k,new k,new k,new k],ie=new k,Jn=new Re,je=new k,$e=new k,Qe=new k,Ee=new k,Te=new k,Fe=new k,yn=new k,jn=new k,$n=new k,ze=new k;function tr(r,t,e,n,i){for(let s=0,o=r.length-3;s<=o;s+=3){ze.fromArray(r,s);let a=i.x*Math.abs(ze.x)+i.y*Math.abs(ze.y)+i.z*Math.abs(ze.z),u=t.dot(ze),l=e.dot(ze),c=n.dot(ze);if(Math.max(-Math.max(u,l,c),Math.min(u,l,c))>a)return!1}return!0}var Et=new k,Qn=new wt,Da=0,Lt=class extends Ae{constructor(t,e,n=!1){if(super(),Array.isArray(t))throw new TypeError("THREE.BufferAttribute: array should be a Typed Array.");this.isBufferAttribute=!0,Object.defineProperty(this,"id",{value:Da++}),this.name="",this.array=t,this.itemSize=e,this.count=t!==void 0?t.length/e:0,this.normalized=n,this.usage=Ys,this.updateRanges=[],this.gpuType=Ws,this.version=0,this._normalizationScale=t!==void 0?Lr(t):void 0}onUploadCallback(){}set needsUpdate(t){t===!0&&this.version++}setUsage(t){return this.usage=t,this}addUpdateRange(t,e){this.updateRanges.push({start:t,count:e})}clearUpdateRanges(){this.updateRanges.length=0}copy(t){return this.name=t.name,this.array=new t.array.constructor(t.array),this.itemSize=t.itemSize,this.count=t.count,this.normalized=t.normalized,this.usage=t.usage,this.gpuType=t.gpuType,this._normalizationScale=t._normalizationScale,this}copyAt(t,e,n){t*=this.itemSize,n*=e.itemSize;for(let i=0,s=this.itemSize;i<s;i++)this.array[t+i]=e.array[n+i];return this}copyArray(t){return this.array.set(t),this}applyMatrix3(t){if(this.itemSize===2)for(let e=0,n=this.count;e<n;e++)Qn.fromBufferAttribute(this,e),Qn.applyMatrix3(t),this.setXY(e,Qn.x,Qn.y);else if(this.itemSize===3)for(let e=0,n=this.count;e<n;e++)Et.fromBufferAttribute(this,e),Et.applyMatrix3(t),this.setXYZ(e,Et.x,Et.y,Et.z);return this}applyMatrix4(t){for(let e=0,n=this.count;e<n;e++)Et.fromBufferAttribute(this,e),Et.applyMatrix4(t),this.setXYZ(e,Et.x,Et.y,Et.z);return this}applyNormalMatrix(t){for(let e=0,n=this.count;e<n;e++)Et.fromBufferAttribute(this,e),Et.applyNormalMatrix(t),this.setXYZ(e,Et.x,Et.y,Et.z);return this}transformDirection(t){for(let e=0,n=this.count;e<n;e++)Et.fromBufferAttribute(this,e),Et.transformDirection(t),this.setXYZ(e,Et.x,Et.y,Et.z);return this}set(t,e=0){return this.array.set(t,e),this}getComponent(t,e){let n=this.array[t*this.itemSize+e];return this.normalized&&(n=this._denormalize(n)),n}setComponent(t,e,n){return this.normalized&&(n=this._normalize(n)),this.array[t*this.itemSize+e]=n,this}getX(t){let e=this.array[t*this.itemSize];return this.normalized&&(e=this._denormalize(e)),e}setX(t,e){return this.normalized&&(e=this._normalize(e)),this.array[t*this.itemSize]=e,this}getY(t){let e=this.array[t*this.itemSize+1];return this.normalized&&(e=this._denormalize(e)),e}setY(t,e){return this.normalized&&(e=this._normalize(e)),this.array[t*this.itemSize+1]=e,this}getZ(t){let e=this.array[t*this.itemSize+2];return this.normalized&&(e=this._denormalize(e)),e}setZ(t,e){return this.normalized&&(e=this._normalize(e)),this.array[t*this.itemSize+2]=e,this}getW(t){let e=this.array[t*this.itemSize+3];return this.normalized&&(e=this._denormalize(e)),e}setW(t,e){return this.normalized&&(e=this._normalize(e)),this.array[t*this.itemSize+3]=e,this}setXY(t,e,n){return t*=this.itemSize,this.normalized&&(e=this._normalize(e),n=this._normalize(n)),this.array[t+0]=e,this.array[t+1]=n,this}setXYZ(t,e,n,i){return t*=this.itemSize,this.normalized&&(e=this._normalize(e),n=this._normalize(n),i=this._normalize(i)),this.array[t+0]=e,this.array[t+1]=n,this.array[t+2]=i,this}setXYZW(t,e,n,i,s){return t*=this.itemSize,this.normalized&&(e=this._normalize(e),n=this._normalize(n),i=this._normalize(i),s=this._normalize(s)),this.array[t+0]=e,this.array[t+1]=n,this.array[t+2]=i,this.array[t+3]=s,this}onUpload(t){return this.onUploadCallback=t,this}clone(){return new this.constructor(this.array,this.itemSize).copy(this)}toJSON(){let t={itemSize:this.itemSize,type:this.array.constructor.name,array:Array.from(this.array),normalized:this.normalized};return t.name=this.name,t.usage=this.usage,t.gpuType=this.gpuType,t}dispose(){this.dispatchEvent({type:"dispose"})}_denormalize(t){let e=this._normalizationScale;return e!==void 0?Math.max(t/e,-1):Sa(t,this.array)}_normalize(t){let e=this._normalizationScale;return e!==void 0?Math.round(t*e):wa(t,this.array)}};var sn=class extends Lt{constructor(t,e,n){super(new Uint16Array(t),e,n)}};var on=class extends Lt{constructor(t,e,n){super(new Uint32Array(t),e,n)}};var ct=class extends Lt{constructor(t,e,n){super(new Float32Array(t),e,n)}},Fa=new Re,bn=new k,er=new k,ke=class{constructor(t=new k,e=-1){this.isSphere=!0,this.center=t,this.radius=e}set(t,e){return this.center.copy(t),this.radius=e,this}setFromPoints(t,e){let n=this.center;e!==void 0?n.copy(e):Fa.setFromPoints(t).getCenter(n);let i=0;for(let s=0,o=t.length;s<o;s++)i=Math.max(i,n.distanceToSquared(t[s]));return this.radius=Math.sqrt(i),this}copy(t){return this.center.copy(t.center),this.radius=t.radius,this}isEmpty(){return this.radius<0}makeEmpty(){return this.center.set(0,0,0),this.radius=-1,this}containsPoint(t){return t.distanceToSquared(this.center)<=this.radius*this.radius}distanceToPoint(t){return t.distanceTo(this.center)-this.radius}intersectsSphere(t){let e=this.radius+t.radius;return t.center.distanceToSquared(this.center)<=e*e}intersectsBox(t){return t.intersectsSphere(this)}intersectsPlane(t){return Math.abs(t.distanceToPoint(this.center))<=this.radius}clampPoint(t,e){let n=this.center.distanceToSquared(t);return e.copy(t),n>this.radius*this.radius&&(e.sub(this.center).normalize(),e.multiplyScalar(this.radius).add(this.center)),e}getBoundingBox(t){return this.isEmpty()?(t.makeEmpty(),t):(t.set(this.center,this.center),t.expandByScalar(this.radius),t)}applyMatrix4(t){return this.center.applyMatrix4(t),this.radius=this.radius*t.getMaxScaleOnAxis(),this}translate(t){return this.center.add(t),this}expandByPoint(t){if(this.isEmpty())return this.center.copy(t),this.radius=0,this;bn.subVectors(t,this.center);let e=bn.lengthSq();if(e>this.radius*this.radius){let n=Math.sqrt(e),i=(n-this.radius)*.5;this.center.addScaledVector(bn,i/n),this.radius+=i}return this}union(t){return t.isEmpty()?this:this.isEmpty()?(this.copy(t),this):(this.center.equals(t.center)===!0?this.radius=Math.max(this.radius,t.radius):(er.subVectors(t.center,this.center).setLength(t.radius),this.expandByPoint(bn.copy(t.center).add(er)),this.expandByPoint(bn.copy(t.center).sub(er))),this)}equals(t){return t.center.equals(this.center)&&t.radius===this.radius}clone(){return new this.constructor().copy(this)}toJSON(){return{radius:this.radius,center:this.center.toArray()}}fromJSON(t){return this.radius=t.radius,this.center.fromArray(t.center),this}},za=0,$t=new Bt,nr=new Ue,tn=new k,Kt=new Re,vn=new Re,Ct=new k,Vt=class r extends Ae{constructor(){super(),this.isBufferGeometry=!0,Object.defineProperty(this,"id",{value:za++}),this.uuid=Dn(),this.name="",this.type="BufferGeometry",this.index=null,this.indirect=null,this.indirectOffset=0,this.attributes={},this.morphAttributes={},this.morphTargetsRelative=!1,this.groups=[],this.boundingBox=null,this.boundingSphere=null,this.drawRange={start:0,count:1/0},this.userData={},this._transformed=!1}getIndex(){return this.index}setIndex(t){return Array.isArray(t)?this.index=new(_a(t)?on:sn)(t,1):this.index=t,this}setIndirect(t,e=0){return this.indirect=t,this.indirectOffset=e,this}getIndirect(){return this.indirect}getAttribute(t){return this.attributes[t]}setAttribute(t,e){return this.attributes[t]=e,this}deleteAttribute(t){return delete this.attributes[t],this}hasAttribute(t){return this.attributes[t]!==void 0}addGroup(t,e,n=0){this.groups.push({start:t,count:e,materialIndex:n})}clearGroups(){this.groups=[]}setDrawRange(t,e){this.drawRange.start=t,this.drawRange.count=e}applyMatrix4(t){let e=this.attributes.position;e!==void 0&&(e.applyMatrix4(t),e.needsUpdate=!0);let n=this.attributes.normal;if(n!==void 0){let s=new ot().getNormalMatrix(t);n.applyNormalMatrix(s),n.needsUpdate=!0}let i=this.attributes.tangent;return i!==void 0&&(i.transformDirection(t),i.needsUpdate=!0),this.boundingBox!==null&&this.computeBoundingBox(),this.boundingSphere!==null&&this.computeBoundingSphere(),this._transformed=!0,this}applyQuaternion(t){return $t.makeRotationFromQuaternion(t),this.applyMatrix4($t),this}rotateX(t){return $t.makeRotationX(t),this.applyMatrix4($t),this}rotateY(t){return $t.makeRotationY(t),this.applyMatrix4($t),this}rotateZ(t){return $t.makeRotationZ(t),this.applyMatrix4($t),this}translate(t,e,n){return $t.makeTranslation(t,e,n),this.applyMatrix4($t),this}scale(t,e,n){return $t.makeScale(t,e,n),this.applyMatrix4($t),this}lookAt(t){return nr.lookAt(t),nr.updateMatrix(),this.applyMatrix4(nr.matrix),this}center(){return this.computeBoundingBox(),this.boundingBox.getCenter(tn).negate(),this.translate(tn.x,tn.y,tn.z),this}setFromPoints(t){let e=this.getAttribute("position");if(e===void 0){let n=[];for(let i=0,s=t.length;i<s;i++){let o=t[i];n.push(o.x,o.y,o.z||0)}this.setAttribute("position",new ct(n,3))}else{let n=Math.min(t.length,e.count);for(let i=0;i<n;i++){let s=t[i];e.setXYZ(i,s.x,s.y,s.z||0)}t.length>e.count&&Tt("BufferGeometry: Buffer size too small for points data. Use .dispose() and create a new geometry."),e.needsUpdate=!0}return this}computeBoundingBox(){this.boundingBox===null&&(this.boundingBox=new Re);let t=this.attributes.position,e=this.morphAttributes.position;if(t&&t.isGLBufferAttribute){St("BufferGeometry.computeBoundingBox(): GLBufferAttribute requires a manual bounding box.",this),this.boundingBox.set(new k(-1/0,-1/0,-1/0),new k(1/0,1/0,1/0));return}if(t!==void 0){if(this.boundingBox.setFromBufferAttribute(t),e)for(let n=0,i=e.length;n<i;n++){let s=e[n];Kt.setFromBufferAttribute(s),this.morphTargetsRelative?(Ct.addVectors(this.boundingBox.min,Kt.min),this.boundingBox.expandByPoint(Ct),Ct.addVectors(this.boundingBox.max,Kt.max),this.boundingBox.expandByPoint(Ct)):(this.boundingBox.expandByPoint(Kt.min),this.boundingBox.expandByPoint(Kt.max))}}else this.boundingBox.makeEmpty();(isNaN(this.boundingBox.min.x)||isNaN(this.boundingBox.min.y)||isNaN(this.boundingBox.min.z))&&St('BufferGeometry.computeBoundingBox(): Computed min/max have NaN values. The "position" attribute is likely to have NaN values.',this)}computeBoundingSphere(){this.boundingSphere===null&&(this.boundingSphere=new ke);let t=this.attributes.position,e=this.morphAttributes.position;if(t&&t.isGLBufferAttribute){St("BufferGeometry.computeBoundingSphere(): GLBufferAttribute requires a manual bounding sphere.",this),this.boundingSphere.set(new k,1/0);return}if(t){let n=this.boundingSphere.center;if(Kt.setFromBufferAttribute(t),e)for(let s=0,o=e.length;s<o;s++){let a=e[s];vn.setFromBufferAttribute(a),this.morphTargetsRelative?(Ct.addVectors(Kt.min,vn.min),Kt.expandByPoint(Ct),Ct.addVectors(Kt.max,vn.max),Kt.expandByPoint(Ct)):(Kt.expandByPoint(vn.min),Kt.expandByPoint(vn.max))}Kt.getCenter(n);let i=0;for(let s=0,o=t.count;s<o;s++)Ct.fromBufferAttribute(t,s),i=Math.max(i,n.distanceToSquared(Ct));if(e)for(let s=0,o=e.length;s<o;s++){let a=e[s],u=this.morphTargetsRelative;for(let l=0,c=a.count;l<c;l++)Ct.fromBufferAttribute(a,l),u&&(tn.fromBufferAttribute(t,l),Ct.add(tn)),i=Math.max(i,n.distanceToSquared(Ct))}this.boundingSphere.radius=Math.sqrt(i),isNaN(this.boundingSphere.radius)&&St('BufferGeometry.computeBoundingSphere(): Computed radius is NaN. The "position" attribute is likely to have NaN values.',this)}}computeTangents(){let t=this.index,e=this.attributes;if(t===null||e.position===void 0||e.normal===void 0||e.uv===void 0){St("BufferGeometry: .computeTangents() failed. Missing required attributes (index, position, normal or uv)");return}let n=e.position,i=e.normal,s=e.uv,o=this.getAttribute("tangent");(o===void 0||o.count!==n.count)&&(o=new Lt(new Float32Array(4*n.count),4),this.setAttribute("tangent",o));let a=[],u=[],l=new Uint8Array(n.count);for(let v=0;v<n.count;v++)a[v]=new k,u[v]=new k;let c=new k,h=new k,f=new k,d=new wt,x=new wt,g=new wt,p=new k,m=new k;function M(v,w,T){l[v]=l[w]=l[T]=1,c.fromBufferAttribute(n,v),h.fromBufferAttribute(n,w),f.fromBufferAttribute(n,T),d.fromBufferAttribute(s,v),x.fromBufferAttribute(s,w),g.fromBufferAttribute(s,T),h.sub(c),f.sub(c),x.sub(d),g.sub(d);let P=1/(x.x*g.y-g.x*x.y);isFinite(P)&&(p.copy(h).multiplyScalar(g.y).addScaledVector(f,-x.y).multiplyScalar(P),m.copy(f).multiplyScalar(x.x).addScaledVector(h,-g.x).multiplyScalar(P),a[v].add(p),a[w].add(p),a[T].add(p),u[v].add(m),u[w].add(m),u[T].add(m))}let _=this.groups;_.length===0&&(_=[{start:0,count:t.count}]);for(let v=0,w=_.length;v<w;++v){let T=_[v],P=T.start,A=T.count;for(let C=P,L=P+A;C<L;C+=3)M(t.getX(C+0),t.getX(C+1),t.getX(C+2))}let b=new k,S=new k,E=new k,I=new k;function R(v){E.fromBufferAttribute(i,v),I.copy(E);let w=a[v];b.copy(w),b.sub(E.multiplyScalar(E.dot(w))).normalize(),S.crossVectors(I,w);let P=S.dot(u[v])<0?-1:1;o.setXYZW(v,b.x,b.y,b.z,P)}for(let v=0,w=n.count;v<w;++v)l[v]&&R(v);this._transformed=!0}computeVertexNormals(){let t=this.index,e=this.getAttribute("position");if(e!==void 0){let n=this.getAttribute("normal");if(n===void 0||n.count!==e.count)n=new Lt(new Float32Array(e.count*3),3),this.setAttribute("normal",n);else for(let f=0,d=n.count;f<d;f++)n.setXYZ(f,0,0,0);let i=new k,s=new k,o=new k,a=new k,u=new k,l=new k,c=new k,h=new k;if(t)for(let f=0,d=t.count;f<d;f+=3){let x=t.getX(f+0),g=t.getX(f+1),p=t.getX(f+2);i.fromBufferAttribute(e,x),s.fromBufferAttribute(e,g),o.fromBufferAttribute(e,p),c.subVectors(o,s),h.subVectors(i,s),c.cross(h),a.fromBufferAttribute(n,x),u.fromBufferAttribute(n,g),l.fromBufferAttribute(n,p),a.add(c),u.add(c),l.add(c),n.setXYZ(x,a.x,a.y,a.z),n.setXYZ(g,u.x,u.y,u.z),n.setXYZ(p,l.x,l.y,l.z)}else for(let f=0,d=e.count;f<d;f+=3)i.fromBufferAttribute(e,f+0),s.fromBufferAttribute(e,f+1),o.fromBufferAttribute(e,f+2),c.subVectors(o,s),h.subVectors(i,s),c.cross(h),n.setXYZ(f+0,c.x,c.y,c.z),n.setXYZ(f+1,c.x,c.y,c.z),n.setXYZ(f+2,c.x,c.y,c.z);this.normalizeNormals(),n.needsUpdate=!0}}normalizeNormals(){let t=this.attributes.normal;for(let e=0,n=t.count;e<n;e++)Ct.fromBufferAttribute(t,e),Ct.normalize(),t.setXYZ(e,Ct.x,Ct.y,Ct.z)}toNonIndexed(){function t(a,u){let l=a.array,c=a.itemSize,h=a.normalized,f=new l.constructor(u.length*c),d=0,x=0;for(let g=0,p=u.length;g<p;g++){a.isInterleavedBufferAttribute?d=u[g]*a.data.stride+a.offset:d=u[g]*c;for(let m=0;m<c;m++)f[x++]=l[d++]}return new Lt(f,c,h)}if(this.index===null)return Tt("BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed."),this;let e=new r,n=this.index.array,i=this.attributes;for(let a in i){let u=i[a],l=t(u,n);e.setAttribute(a,l)}let s=this.morphAttributes;for(let a in s){let u=[],l=s[a];for(let c=0,h=l.length;c<h;c++){let f=l[c],d=t(f,n);u.push(d)}e.morphAttributes[a]=u}e.morphTargetsRelative=this.morphTargetsRelative;let o=this.groups;for(let a=0,u=o.length;a<u;a++){let l=o[a];e.addGroup(l.start,l.count,l.materialIndex)}return e}toJSON(){let t={metadata:{version:4.7,type:"BufferGeometry",generator:"BufferGeometry.toJSON"}};if(t.uuid=this.uuid,t.type=this.parameters!==void 0&&this._transformed===!0?"BufferGeometry":this.type,t.name=this.name,Object.keys(this.userData).length>0&&(t.userData=this.userData),this.parameters!==void 0&&this._transformed!==!0){let u=this.parameters;for(let l in u)u[l]!==void 0&&(t[l]=u[l]);return t}t.data={attributes:{}};let e=this.index;e!==null&&(t.data.index={type:e.array.constructor.name,array:Array.prototype.slice.call(e.array)});let n=this.attributes;for(let u in n){let l=n[u];t.data.attributes[u]=l.toJSON(t.data)}let i={},s=!1;for(let u in this.morphAttributes){let l=this.morphAttributes[u],c=[];for(let h=0,f=l.length;h<f;h++){let d=l[h];c.push(d.toJSON(t.data))}c.length>0&&(i[u]=c,s=!0)}s&&(t.data.morphAttributes=i,t.data.morphTargetsRelative=this.morphTargetsRelative);let o=this.groups;o.length>0&&(t.data.groups=JSON.parse(JSON.stringify(o)));let a=this.boundingSphere;return a!==null&&(t.data.boundingSphere=a.toJSON()),t}clone(){return new this.constructor().copy(this)}copy(t){this.index=null,this.attributes={},this.morphAttributes={},this.groups=[],this.boundingBox=null,this.boundingSphere=null;let e={};this.name=t.name;let n=t.index;n!==null&&this.setIndex(n.clone());let i=t.attributes;for(let l in i){let c=i[l];this.setAttribute(l,c.clone(e))}let s=t.morphAttributes;for(let l in s){let c=[],h=s[l];for(let f=0,d=h.length;f<d;f++)c.push(h[f].clone(e));this.morphAttributes[l]=c}this.morphTargetsRelative=t.morphTargetsRelative;let o=t.groups;for(let l=0,c=o.length;l<c;l++){let h=o[l];this.addGroup(h.start,h.count,h.materialIndex)}let a=t.boundingBox;a!==null&&(this.boundingBox=a.clone());let u=t.boundingSphere;return u!==null&&(this.boundingSphere=u.clone()),this.drawRange.start=t.drawRange.start,this.drawRange.count=t.drawRange.count,this.userData=t.userData,this._transformed=t._transformed,this}dispose(){this.dispatchEvent({type:"dispose"})}};var ir=new k,Oa=new k,Ua=new ot,hi=class{constructor(t=new k(1,0,0),e=0){this.isPlane=!0,this.normal=t,this.constant=e}set(t,e){return this.normal.copy(t),this.constant=e,this}setComponents(t,e,n,i){return this.normal.set(t,e,n),this.constant=i,this}setFromNormalAndCoplanarPoint(t,e){return this.normal.copy(t),this.constant=-e.dot(this.normal),this}setFromCoplanarPoints(t,e,n){let i=ir.subVectors(n,e).cross(Oa.subVectors(t,e)).normalize();return this.setFromNormalAndCoplanarPoint(i,t),this}copy(t){return this.normal.copy(t.normal),this.constant=t.constant,this}normalize(){let t=1/this.normal.length();return this.normal.multiplyScalar(t),this.constant*=t,this}negate(){return this.constant*=-1,this.normal.negate(),this}distanceToPoint(t){return this.normal.dot(t)+this.constant}distanceToSphere(t){return this.distanceToPoint(t.center)-t.radius}projectPoint(t,e){return e.copy(t).addScaledVector(this.normal,-this.distanceToPoint(t))}intersectLine(t,e,n=!0){let i=t.delta(ir),s=this.normal.dot(i);if(s===0)return this.distanceToPoint(t.start)===0?e.copy(t.start):null;let o=-(t.start.dot(this.normal)+this.constant)/s;return n===!0&&(o<0||o>1)?null:e.copy(t.start).addScaledVector(i,o)}intersectsLine(t){let e=this.distanceToPoint(t.start),n=this.distanceToPoint(t.end);return e<0&&n>0||n<0&&e>0}intersectsBox(t){return t.intersectsPlane(this)}intersectsSphere(t){return t.intersectsPlane(this)}coplanarPoint(t){return t.copy(this.normal).multiplyScalar(-this.constant)}applyMatrix4(t,e){let n=e||Ua.getNormalMatrix(t),i=this.coplanarPoint(ir).applyMatrix4(t),s=this.normal.applyMatrix3(n).normalize();return this.constant=-i.dot(s),this}translate(t){return this.constant-=t.dot(this.normal),this}equals(t){return t.normal.equals(this.normal)&&t.constant===this.constant}clone(){return new this.constructor().copy(this)}toJSON(){return{normal:this.normal.toArray(),constant:this.constant}}fromJSON(t){return this.normal.fromArray(t.normal),this.constant=t.constant,this}},ka=0,fi=class extends Ae{constructor(){super(),this.isMaterial=!0,Object.defineProperty(this,"id",{value:ka++}),this.uuid=Dn(),this.name="",this.type="Material",this.blending=Ds,this.side=Ns,this.vertexColors=!1,this.opacity=1,this.transparent=!1,this.alphaHash=!1,this.blendSrc=zs,this.blendDst=Os,this.blendEquation=Fs,this.blendSrcAlpha=null,this.blendDstAlpha=null,this.blendEquationAlpha=null,this.blendColor=new xt(0,0,0),this.blendAlpha=0,this.depthFunc=si,this.depthTest=!0,this.depthWrite=!0,this.stencilWriteMask=255,this.stencilFunc=Xs,this.stencilRef=0,this.stencilFuncMask=255,this.stencilFail=ii,this.stencilZFail=ii,this.stencilZPass=ii,this.stencilWrite=!1,this.clippingPlanes=null,this.clipIntersection=!1,this.clipShadows=!1,this.shadowSide=null,this.colorWrite=!0,this.precision=null,this.polygonOffset=!1,this.polygonOffsetFactor=0,this.polygonOffsetUnits=0,this.dithering=!1,this.alphaToCoverage=!1,this.premultipliedAlpha=!1,this.forceSinglePass=!1,this.allowOverride=!0,this.visible=!0,this.toneMapped=!0,this.userData={},this.version=0,this._alphaTest=0}get alphaTest(){return this._alphaTest}set alphaTest(t){this._alphaTest>0!=t>0&&this.version++,this._alphaTest=t}onBeforeRender(){}onBeforeCompile(){}customProgramCacheKey(){return this.onBeforeCompile.toString()}setValues(t){if(t!==void 0)for(let e in t){let n=t[e];if(n===void 0){Tt(`Material: parameter '${e}' has value of undefined.`);continue}let i=this[e];if(i===void 0){Tt(`Material: '${e}' is not a property of THREE.${this.type}.`);continue}i&&i.isColor?i.set(n):i&&i.isVector2&&n&&n.isVector2||i&&i.isEuler&&n&&n.isEuler||i&&i.isVector3&&n&&n.isVector3?i.copy(n):this[e]=n}}toJSON(t){let e=t===void 0||typeof t=="string";e&&(t={textures:{},images:{}});let n={metadata:{version:4.7,type:"Material",generator:"Material.toJSON"}};n.uuid=this.uuid,n.type=this.type,n.blending=this.blending,n.side=this.side,n.shadowSide=this.shadowSide,n.vertexColors=this.vertexColors,n.opacity=this.opacity,n.transparent=this.transparent,n.blendSrc=this.blendSrc,n.blendDst=this.blendDst,n.blendEquation=this.blendEquation,n.blendSrcAlpha=this.blendSrcAlpha,n.blendDstAlpha=this.blendDstAlpha,n.blendEquationAlpha=this.blendEquationAlpha,n.blendColor=this.blendColor.getHex(),n.blendAlpha=this.blendAlpha,n.depthFunc=this.depthFunc,n.depthTest=this.depthTest,n.depthWrite=this.depthWrite,n.colorWrite=this.colorWrite,n.clipIntersection=this.clipIntersection,n.clipShadows=this.clipShadows,n.stencilWriteMask=this.stencilWriteMask,n.stencilFunc=this.stencilFunc,n.stencilRef=this.stencilRef,n.stencilFuncMask=this.stencilFuncMask,n.stencilFail=this.stencilFail,n.stencilZFail=this.stencilZFail,n.stencilZPass=this.stencilZPass,n.stencilWrite=this.stencilWrite,n.polygonOffset=this.polygonOffset,n.polygonOffsetFactor=this.polygonOffsetFactor,n.polygonOffsetUnits=this.polygonOffsetUnits,n.dithering=this.dithering,n.alphaTest=this.alphaTest,n.alphaHash=this.alphaHash,n.alphaToCoverage=this.alphaToCoverage,n.premultipliedAlpha=this.premultipliedAlpha,n.forceSinglePass=this.forceSinglePass,n.allowOverride=this.allowOverride,n.visible=this.visible,n.toneMapped=this.toneMapped,n.name=this.name,this.color&&this.color.isColor&&(n.color=this.color.getHex()),this.roughness!==void 0&&(n.roughness=this.roughness),this.metalness!==void 0&&(n.metalness=this.metalness),this.sheen!==void 0&&(n.sheen=this.sheen),this.sheenColor&&this.sheenColor.isColor&&(n.sheenColor=this.sheenColor.getHex()),this.sheenRoughness!==void 0&&(n.sheenRoughness=this.sheenRoughness),this.emissive&&this.emissive.isColor&&(n.emissive=this.emissive.getHex()),this.emissiveIntensity!==void 0&&(n.emissiveIntensity=this.emissiveIntensity),this.specular&&this.specular.isColor&&(n.specular=this.specular.getHex()),this.specularIntensity!==void 0&&(n.specularIntensity=this.specularIntensity),this.specularColor&&this.specularColor.isColor&&(n.specularColor=this.specularColor.getHex()),this.shininess!==void 0&&(n.shininess=this.shininess),this.clearcoat!==void 0&&(n.clearcoat=this.clearcoat),this.clearcoatRoughness!==void 0&&(n.clearcoatRoughness=this.clearcoatRoughness),this.diffuseRoughness!==void 0&&(n.diffuseRoughness=this.diffuseRoughness),this.diffuseRoughnessMap&&this.diffuseRoughnessMap.isTexture&&(n.diffuseRoughnessMap=this.diffuseRoughnessMap.toJSON(t).uuid),this.clearcoatMap&&this.clearcoatMap.isTexture&&(n.clearcoatMap=this.clearcoatMap.toJSON(t).uuid),this.clearcoatRoughnessMap&&this.clearcoatRoughnessMap.isTexture&&(n.clearcoatRoughnessMap=this.clearcoatRoughnessMap.toJSON(t).uuid),this.clearcoatNormalMap&&this.clearcoatNormalMap.isTexture&&(n.clearcoatNormalMap=this.clearcoatNormalMap.toJSON(t).uuid,n.clearcoatNormalScale=this.clearcoatNormalScale.toArray()),this.sheenColorMap&&this.sheenColorMap.isTexture&&(n.sheenColorMap=this.sheenColorMap.toJSON(t).uuid),this.sheenRoughnessMap&&this.sheenRoughnessMap.isTexture&&(n.sheenRoughnessMap=this.sheenRoughnessMap.toJSON(t).uuid),this.dispersion!==void 0&&(n.dispersion=this.dispersion),this.retroreflectivity!==void 0&&(n.retroreflectivity=this.retroreflectivity),this.iridescence!==void 0&&(n.iridescence=this.iridescence),this.iridescenceIOR!==void 0&&(n.iridescenceIOR=this.iridescenceIOR),this.iridescenceThicknessMinimum!==void 0&&(n.iridescenceThicknessMinimum=this.iridescenceThicknessMinimum),this.iridescenceThicknessMaximum!==void 0&&(n.iridescenceThicknessMaximum=this.iridescenceThicknessMaximum),this.iridescenceMap&&this.iridescenceMap.isTexture&&(n.iridescenceMap=this.iridescenceMap.toJSON(t).uuid),this.iridescenceThicknessMap&&this.iridescenceThicknessMap.isTexture&&(n.iridescenceThicknessMap=this.iridescenceThicknessMap.toJSON(t).uuid),this.anisotropy!==void 0&&(n.anisotropy=this.anisotropy),this.anisotropyRotation!==void 0&&(n.anisotropyRotation=this.anisotropyRotation),this.anisotropyMap&&this.anisotropyMap.isTexture&&(n.anisotropyMap=this.anisotropyMap.toJSON(t).uuid),this.map&&this.map.isTexture&&(n.map=this.map.toJSON(t).uuid),this.matcap&&this.matcap.isTexture&&(n.matcap=this.matcap.toJSON(t).uuid),this.alphaMap&&this.alphaMap.isTexture&&(n.alphaMap=this.alphaMap.toJSON(t).uuid),this.lightMap&&this.lightMap.isTexture&&(n.lightMap=this.lightMap.toJSON(t).uuid,n.lightMapIntensity=this.lightMapIntensity),this.aoMap&&this.aoMap.isTexture&&(n.aoMap=this.aoMap.toJSON(t).uuid,n.aoMapIntensity=this.aoMapIntensity),this.bumpMap&&this.bumpMap.isTexture&&(n.bumpMap=this.bumpMap.toJSON(t).uuid,n.bumpScale=this.bumpScale),this.normalMap&&this.normalMap.isTexture&&(n.normalMap=this.normalMap.toJSON(t).uuid,n.normalMapType=this.normalMapType,n.normalScale=this.normalScale.toArray()),this.displacementMap&&this.displacementMap.isTexture&&(n.displacementMap=this.displacementMap.toJSON(t).uuid,n.displacementScale=this.displacementScale,n.displacementBias=this.displacementBias),this.roughnessMap&&this.roughnessMap.isTexture&&(n.roughnessMap=this.roughnessMap.toJSON(t).uuid),this.metalnessMap&&this.metalnessMap.isTexture&&(n.metalnessMap=this.metalnessMap.toJSON(t).uuid),this.emissiveMap&&this.emissiveMap.isTexture&&(n.emissiveMap=this.emissiveMap.toJSON(t).uuid),this.specularMap&&this.specularMap.isTexture&&(n.specularMap=this.specularMap.toJSON(t).uuid),this.specularIntensityMap&&this.specularIntensityMap.isTexture&&(n.specularIntensityMap=this.specularIntensityMap.toJSON(t).uuid),this.specularColorMap&&this.specularColorMap.isTexture&&(n.specularColorMap=this.specularColorMap.toJSON(t).uuid),this.envMap&&this.envMap.isTexture&&(n.envMap=this.envMap.toJSON(t).uuid,this.combine!==void 0&&(n.combine=this.combine)),this.envMapRotation!==void 0&&(n.envMapRotation=this.envMapRotation.toArray()),this.envMapIntensity!==void 0&&(n.envMapIntensity=this.envMapIntensity),this.reflectivity!==void 0&&(n.reflectivity=this.reflectivity),this.refractionRatio!==void 0&&(n.refractionRatio=this.refractionRatio),this.gradientMap&&this.gradientMap.isTexture&&(n.gradientMap=this.gradientMap.toJSON(t).uuid),this.transmission!==void 0&&(n.transmission=this.transmission),this.transmissionMap&&this.transmissionMap.isTexture&&(n.transmissionMap=this.transmissionMap.toJSON(t).uuid),this.thickness!==void 0&&(n.thickness=this.thickness),this.thicknessMap&&this.thicknessMap.isTexture&&(n.thicknessMap=this.thicknessMap.toJSON(t).uuid),this.attenuationDistance!==void 0&&(n.attenuationDistance=this.attenuationDistance),this.attenuationColor!==void 0&&(n.attenuationColor=this.attenuationColor.getHex()),this.size!==void 0&&(n.size=this.size),this.sizeAttenuation!==void 0&&(n.sizeAttenuation=this.sizeAttenuation),Array.isArray(this.clippingPlanes)&&this.clippingPlanes.length>0&&(n.clippingPlanes=this.clippingPlanes.map(s=>s.toJSON())),this.rotation!==void 0&&(n.rotation=this.rotation),this.depthPacking!==void 0&&(n.depthPacking=this.depthPacking),this.linewidth!==void 0&&(n.linewidth=this.linewidth),this.linecap!==void 0&&(n.linecap=this.linecap),this.linejoin!==void 0&&(n.linejoin=this.linejoin),this.dashSize!==void 0&&(n.dashSize=this.dashSize),this.gapSize!==void 0&&(n.gapSize=this.gapSize),this.scale!==void 0&&(n.scale=this.scale),this.wireframe!==void 0&&(n.wireframe=this.wireframe),this.wireframeLinewidth!==void 0&&(n.wireframeLinewidth=this.wireframeLinewidth),this.wireframeLinecap!==void 0&&(n.wireframeLinecap=this.wireframeLinecap),this.wireframeLinejoin!==void 0&&(n.wireframeLinejoin=this.wireframeLinejoin),this.flatShading!==void 0&&(n.flatShading=this.flatShading),this.fog!==void 0&&(n.fog=this.fog),Object.keys(this.userData).length>0&&(n.userData=this.userData);function i(s){let o=[];for(let a in s){let u=s[a];delete u.metadata,o.push(u)}return o}if(e){let s=i(t.textures),o=i(t.images);s.length>0&&(n.textures=s),o.length>0&&(n.images=o)}return n}fromJSON(t,e){if(t.uuid!==void 0&&(this.uuid=t.uuid),t.name!==void 0&&(this.name=t.name),t.color!==void 0&&this.color!==void 0&&this.color.setHex(t.color),t.roughness!==void 0&&(this.roughness=t.roughness),t.metalness!==void 0&&(this.metalness=t.metalness),t.sheen!==void 0&&(this.sheen=t.sheen),t.sheenColor!==void 0&&(this.sheenColor=new xt().setHex(t.sheenColor)),t.sheenRoughness!==void 0&&(this.sheenRoughness=t.sheenRoughness),t.emissive!==void 0&&this.emissive!==void 0&&this.emissive.setHex(t.emissive),t.specular!==void 0&&this.specular!==void 0&&this.specular.setHex(t.specular),t.specularIntensity!==void 0&&(this.specularIntensity=t.specularIntensity),t.specularColor!==void 0&&this.specularColor!==void 0&&this.specularColor.setHex(t.specularColor),t.shininess!==void 0&&(this.shininess=t.shininess),t.clearcoat!==void 0&&(this.clearcoat=t.clearcoat),t.clearcoatRoughness!==void 0&&(this.clearcoatRoughness=t.clearcoatRoughness),t.diffuseRoughness!==void 0&&(this.diffuseRoughness=t.diffuseRoughness),t.dispersion!==void 0&&(this.dispersion=t.dispersion),t.retroreflectivity!==void 0&&(this.retroreflectivity=t.retroreflectivity),t.iridescence!==void 0&&(this.iridescence=t.iridescence),t.iridescenceIOR!==void 0&&(this.iridescenceIOR=t.iridescenceIOR),t.iridescenceThicknessMinimum!==void 0&&(this.iridescenceThicknessMinimum=t.iridescenceThicknessMinimum),t.iridescenceThicknessMaximum!==void 0&&(this.iridescenceThicknessMaximum=t.iridescenceThicknessMaximum),t.iridescenceThicknessRange!==void 0&&(this.iridescenceThicknessMinimum=t.iridescenceThicknessRange[0],this.iridescenceThicknessMaximum=t.iridescenceThicknessRange[1]),t.transmission!==void 0&&(this.transmission=t.transmission),t.thickness!==void 0&&(this.thickness=t.thickness),t.attenuationDistance!==void 0&&(this.attenuationDistance=t.attenuationDistance),t.attenuationColor!==void 0&&this.attenuationColor!==void 0&&this.attenuationColor.setHex(t.attenuationColor),t.anisotropy!==void 0&&(this.anisotropy=t.anisotropy),t.anisotropyRotation!==void 0&&(this.anisotropyRotation=t.anisotropyRotation),t.fog!==void 0&&(this.fog=t.fog),t.flatShading!==void 0&&(this.flatShading=t.flatShading),t.blending!==void 0&&(this.blending=t.blending),t.combine!==void 0&&(this.combine=t.combine),t.side!==void 0&&(this.side=t.side),t.shadowSide!==void 0&&(this.shadowSide=t.shadowSide),t.opacity!==void 0&&(this.opacity=t.opacity),t.transparent!==void 0&&(this.transparent=t.transparent),t.alphaTest!==void 0&&(this.alphaTest=t.alphaTest),t.alphaHash!==void 0&&(this.alphaHash=t.alphaHash),t.depthFunc!==void 0&&(this.depthFunc=t.depthFunc),t.depthTest!==void 0&&(this.depthTest=t.depthTest),t.depthWrite!==void 0&&(this.depthWrite=t.depthWrite),t.colorWrite!==void 0&&(this.colorWrite=t.colorWrite),t.clippingPlanes!==void 0&&(this.clippingPlanes=t.clippingPlanes.map(n=>new hi().fromJSON(n))),t.clipIntersection!==void 0&&(this.clipIntersection=t.clipIntersection),t.clipShadows!==void 0&&(this.clipShadows=t.clipShadows),t.depthPacking!==void 0&&(this.depthPacking=t.depthPacking),t.blendSrc!==void 0&&(this.blendSrc=t.blendSrc),t.blendDst!==void 0&&(this.blendDst=t.blendDst),t.blendEquation!==void 0&&(this.blendEquation=t.blendEquation),t.blendSrcAlpha!==void 0&&(this.blendSrcAlpha=t.blendSrcAlpha),t.blendDstAlpha!==void 0&&(this.blendDstAlpha=t.blendDstAlpha),t.blendEquationAlpha!==void 0&&(this.blendEquationAlpha=t.blendEquationAlpha),t.blendColor!==void 0&&this.blendColor!==void 0&&this.blendColor.setHex(t.blendColor),t.blendAlpha!==void 0&&(this.blendAlpha=t.blendAlpha),t.stencilWriteMask!==void 0&&(this.stencilWriteMask=t.stencilWriteMask),t.stencilFunc!==void 0&&(this.stencilFunc=t.stencilFunc),t.stencilRef!==void 0&&(this.stencilRef=t.stencilRef),t.stencilFuncMask!==void 0&&(this.stencilFuncMask=t.stencilFuncMask),t.stencilFail!==void 0&&(this.stencilFail=t.stencilFail),t.stencilZFail!==void 0&&(this.stencilZFail=t.stencilZFail),t.stencilZPass!==void 0&&(this.stencilZPass=t.stencilZPass),t.stencilWrite!==void 0&&(this.stencilWrite=t.stencilWrite),t.wireframe!==void 0&&(this.wireframe=t.wireframe),t.wireframeLinewidth!==void 0&&(this.wireframeLinewidth=t.wireframeLinewidth),t.wireframeLinecap!==void 0&&(this.wireframeLinecap=t.wireframeLinecap),t.wireframeLinejoin!==void 0&&(this.wireframeLinejoin=t.wireframeLinejoin),t.rotation!==void 0&&(this.rotation=t.rotation),t.linewidth!==void 0&&(this.linewidth=t.linewidth),t.linecap!==void 0&&(this.linecap=t.linecap),t.linejoin!==void 0&&(this.linejoin=t.linejoin),t.dashSize!==void 0&&(this.dashSize=t.dashSize),t.gapSize!==void 0&&(this.gapSize=t.gapSize),t.scale!==void 0&&(this.scale=t.scale),t.polygonOffset!==void 0&&(this.polygonOffset=t.polygonOffset),t.polygonOffsetFactor!==void 0&&(this.polygonOffsetFactor=t.polygonOffsetFactor),t.polygonOffsetUnits!==void 0&&(this.polygonOffsetUnits=t.polygonOffsetUnits),t.dithering!==void 0&&(this.dithering=t.dithering),t.alphaToCoverage!==void 0&&(this.alphaToCoverage=t.alphaToCoverage),t.premultipliedAlpha!==void 0&&(this.premultipliedAlpha=t.premultipliedAlpha),t.forceSinglePass!==void 0&&(this.forceSinglePass=t.forceSinglePass),t.allowOverride!==void 0&&(this.allowOverride=t.allowOverride),t.visible!==void 0&&(this.visible=t.visible),t.toneMapped!==void 0&&(this.toneMapped=t.toneMapped),t.userData!==void 0&&(this.userData=t.userData),t.vertexColors!==void 0&&(typeof t.vertexColors=="number"?this.vertexColors=t.vertexColors>0:this.vertexColors=t.vertexColors),t.size!==void 0&&(this.size=t.size),t.sizeAttenuation!==void 0&&(this.sizeAttenuation=t.sizeAttenuation),t.map!==void 0&&(this.map=e[t.map]||null),t.matcap!==void 0&&(this.matcap=e[t.matcap]||null),t.alphaMap!==void 0&&(this.alphaMap=e[t.alphaMap]||null),t.bumpMap!==void 0&&(this.bumpMap=e[t.bumpMap]||null),t.bumpScale!==void 0&&(this.bumpScale=t.bumpScale),t.normalMap!==void 0&&(this.normalMap=e[t.normalMap]||null),t.normalMapType!==void 0&&(this.normalMapType=t.normalMapType),t.normalScale!==void 0){let n=t.normalScale;Array.isArray(n)===!1&&(n=[n,n]),this.normalScale=new wt().fromArray(n)}return t.displacementMap!==void 0&&(this.displacementMap=e[t.displacementMap]||null),t.displacementScale!==void 0&&(this.displacementScale=t.displacementScale),t.displacementBias!==void 0&&(this.displacementBias=t.displacementBias),t.roughnessMap!==void 0&&(this.roughnessMap=e[t.roughnessMap]||null),t.metalnessMap!==void 0&&(this.metalnessMap=e[t.metalnessMap]||null),t.emissiveMap!==void 0&&(this.emissiveMap=e[t.emissiveMap]||null),t.emissiveIntensity!==void 0&&(this.emissiveIntensity=t.emissiveIntensity),t.specularMap!==void 0&&(this.specularMap=e[t.specularMap]||null),t.specularIntensityMap!==void 0&&(this.specularIntensityMap=e[t.specularIntensityMap]||null),t.specularColorMap!==void 0&&(this.specularColorMap=e[t.specularColorMap]||null),t.envMap!==void 0&&(this.envMap=e[t.envMap]||null),t.envMapRotation!==void 0&&this.envMapRotation.fromArray(t.envMapRotation),t.envMapIntensity!==void 0&&(this.envMapIntensity=t.envMapIntensity),t.reflectivity!==void 0&&(this.reflectivity=t.reflectivity),t.refractionRatio!==void 0&&(this.refractionRatio=t.refractionRatio),t.lightMap!==void 0&&(this.lightMap=e[t.lightMap]||null),t.lightMapIntensity!==void 0&&(this.lightMapIntensity=t.lightMapIntensity),t.aoMap!==void 0&&(this.aoMap=e[t.aoMap]||null),t.aoMapIntensity!==void 0&&(this.aoMapIntensity=t.aoMapIntensity),t.gradientMap!==void 0&&(this.gradientMap=e[t.gradientMap]||null),t.clearcoatMap!==void 0&&(this.clearcoatMap=e[t.clearcoatMap]||null),t.clearcoatRoughnessMap!==void 0&&(this.clearcoatRoughnessMap=e[t.clearcoatRoughnessMap]||null),t.clearcoatNormalMap!==void 0&&(this.clearcoatNormalMap=e[t.clearcoatNormalMap]||null),t.clearcoatNormalScale!==void 0&&(this.clearcoatNormalScale=new wt().fromArray(t.clearcoatNormalScale)),t.diffuseRoughnessMap!==void 0&&(this.diffuseRoughnessMap=e[t.diffuseRoughnessMap]||null),t.iridescenceMap!==void 0&&(this.iridescenceMap=e[t.iridescenceMap]||null),t.iridescenceThicknessMap!==void 0&&(this.iridescenceThicknessMap=e[t.iridescenceThicknessMap]||null),t.transmissionMap!==void 0&&(this.transmissionMap=e[t.transmissionMap]||null),t.thicknessMap!==void 0&&(this.thicknessMap=e[t.thicknessMap]||null),t.anisotropyMap!==void 0&&(this.anisotropyMap=e[t.anisotropyMap]||null),t.sheenColorMap!==void 0&&(this.sheenColorMap=e[t.sheenColorMap]||null),t.sheenRoughnessMap!==void 0&&(this.sheenRoughnessMap=e[t.sheenRoughnessMap]||null),this}clone(){return new this.constructor().copy(this)}copy(t){this.name=t.name,this.blending=t.blending,this.side=t.side,this.vertexColors=t.vertexColors,this.opacity=t.opacity,this.transparent=t.transparent,this.blendSrc=t.blendSrc,this.blendDst=t.blendDst,this.blendEquation=t.blendEquation,this.blendSrcAlpha=t.blendSrcAlpha,this.blendDstAlpha=t.blendDstAlpha,this.blendEquationAlpha=t.blendEquationAlpha,this.blendColor.copy(t.blendColor),this.blendAlpha=t.blendAlpha,this.depthFunc=t.depthFunc,this.depthTest=t.depthTest,this.depthWrite=t.depthWrite,this.stencilWriteMask=t.stencilWriteMask,this.stencilFunc=t.stencilFunc,this.stencilRef=t.stencilRef,this.stencilFuncMask=t.stencilFuncMask,this.stencilFail=t.stencilFail,this.stencilZFail=t.stencilZFail,this.stencilZPass=t.stencilZPass,this.stencilWrite=t.stencilWrite;let e=t.clippingPlanes,n=null;if(e!==null){let i=e.length;n=new Array(i);for(let s=0;s!==i;++s)n[s]=e[s].clone()}return this.clippingPlanes=n,this.clipIntersection=t.clipIntersection,this.clipShadows=t.clipShadows,this.shadowSide=t.shadowSide,this.colorWrite=t.colorWrite,this.precision=t.precision,this.polygonOffset=t.polygonOffset,this.polygonOffsetFactor=t.polygonOffsetFactor,this.polygonOffsetUnits=t.polygonOffsetUnits,this.dithering=t.dithering,this.alphaTest=t.alphaTest,this.alphaHash=t.alphaHash,this.alphaToCoverage=t.alphaToCoverage,this.premultipliedAlpha=t.premultipliedAlpha,this.forceSinglePass=t.forceSinglePass,this.allowOverride=t.allowOverride,this.visible=t.visible,this.toneMapped=t.toneMapped,this.userData=JSON.parse(JSON.stringify(t.userData)),this}dispose(){this.dispatchEvent({type:"dispose"})}set needsUpdate(t){t===!0&&this.version++}};var an=class extends Oe{constructor(t=null,e=1,n=1,i,s,o,a,u,l=rn,c=rn,h,f){super(null,o,a,u,l,c,i,s,h,f),this.isDataTexture=!0,this.image={data:t,width:e,height:n},this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1}};var Nt=class r extends Vt{constructor(t=1,e=1,n=1,i=1,s=1,o=1){super(),this.type="BoxGeometry",this.parameters={width:t,height:e,depth:n,widthSegments:i,heightSegments:s,depthSegments:o};let a=this;i=Math.floor(i),s=Math.floor(s),o=Math.floor(o);let u=[],l=[],c=[],h=[],f=0,d=0;x("z","y","x",-1,-1,n,e,t,o,s,0),x("z","y","x",1,-1,n,e,-t,o,s,1),x("x","z","y",1,1,t,n,e,i,o,2),x("x","z","y",1,-1,t,n,-e,i,o,3),x("x","y","z",1,-1,t,e,n,i,s,4),x("x","y","z",-1,-1,t,e,-n,i,s,5),this.setIndex(u),this.setAttribute("position",new ct(l,3)),this.setAttribute("normal",new ct(c,3)),this.setAttribute("uv",new ct(h,2));function x(g,p,m,M,_,b,S,E,I,R,v){let w=b/I,T=S/R,P=b/2,A=S/2,C=E/2,L=I+1,O=R+1,z=0,B=0,N=new k;for(let G=0;G<O;G++){let V=G*T-A;for(let q=0;q<L;q++){let Y=q*w-P;N[g]=Y*M,N[p]=V*_,N[m]=C,l.push(N.x,N.y,N.z),N[g]=0,N[p]=0,N[m]=E>0?1:-1,c.push(N.x,N.y,N.z),h.push(q/I),h.push(1-G/R),z+=1}}for(let G=0;G<R;G++)for(let V=0;V<I;V++){let q=f+V+L*G,Y=f+V+L*(G+1),F=f+(V+1)+L*(G+1),W=f+(V+1)+L*G;u.push(q,Y,W),u.push(Y,F,W),B+=6}a.addGroup(d,B,v),d+=B,f+=z}}copy(t){return super.copy(t),this.parameters=Object.assign({},t.parameters),this}static fromJSON(t){return new r(t.width,t.height,t.depth,t.widthSegments,t.heightSegments,t.depthSegments)}},An=class r extends Vt{constructor(t=1,e=1,n=4,i=8,s=1){super(),this.type="CapsuleGeometry",this.parameters={radius:t,height:e,capSegments:n,radialSegments:i,heightSegments:s},e=Math.max(0,e),n=Math.max(1,Math.floor(n)),i=Math.max(3,Math.floor(i)),s=Math.max(1,Math.floor(s));let o=[],a=[],u=[],l=[],c=e/2,h=Math.PI/2*t,f=e,d=2*h+f,x=n*2+s,g=i+1,p=new k,m=new k;for(let M=0;M<=x;M++){let _=0,b=0,S=0,E=0;if(M<=n){let v=M/n,w=v*Math.PI/2;b=-c-t*Math.cos(w),S=t*Math.sin(w),E=-t*Math.cos(w),_=v*h}else if(M<=n+s){let v=(M-n)/s;b=-c+v*e,S=t,E=0,_=h+v*f}else{let v=(M-n-s)/n,w=v*Math.PI/2;b=c+t*Math.sin(w),S=t*Math.cos(w),E=t*Math.sin(w),_=h+f+v*h}let I=Math.max(0,Math.min(1,_/d)),R=0;M===0?R=.5/i:M===x&&(R=-.5/i);for(let v=0;v<=i;v++){let w=v/i,T=w*Math.PI*2,P=Math.sin(T),A=Math.cos(T);m.x=-S*A,m.y=b,m.z=S*P,a.push(m.x,m.y,m.z),p.set(-S*A,E,S*P),p.normalize(),u.push(p.x,p.y,p.z),l.push(w+R,I)}if(M>0){let v=(M-1)*g;for(let w=0;w<i;w++){let T=v+w,P=v+w+1,A=M*g+w,C=M*g+w+1;o.push(T,P,A),o.push(P,C,A)}}}this.setIndex(o),this.setAttribute("position",new ct(a,3)),this.setAttribute("normal",new ct(u,3)),this.setAttribute("uv",new ct(l,2))}copy(t){return super.copy(t),this.parameters=Object.assign({},t.parameters),this}static fromJSON(t){return new r(t.radius,t.height,t.capSegments,t.radialSegments,t.heightSegments)}},ae=class r extends Vt{constructor(t=1,e=32,n=0,i=Math.PI*2){super(),this.type="CircleGeometry",this.parameters={radius:t,segments:e,thetaStart:n,thetaLength:i},e=Math.max(3,e);let s=[],o=[],a=[],u=[],l=new k,c=new wt;o.push(0,0,0),a.push(0,0,1),u.push(.5,.5);for(let h=0,f=3;h<=e;h++,f+=3){let d=n+h/e*i;l.x=t*Math.cos(d),l.y=t*Math.sin(d),o.push(l.x,l.y,l.z),a.push(0,0,1),c.x=(o[f]/t+1)/2,c.y=(o[f+1]/t+1)/2,u.push(c.x,c.y)}for(let h=1;h<=e;h++)s.push(h,h+1,0);this.setIndex(s),this.setAttribute("position",new ct(o,3)),this.setAttribute("normal",new ct(a,3)),this.setAttribute("uv",new ct(u,2))}copy(t){return super.copy(t),this.parameters=Object.assign({},t.parameters),this}static fromJSON(t){return new r(t.radius,t.segments,t.thetaStart,t.thetaLength)}},It=class r extends Vt{constructor(t=1,e=1,n=1,i=32,s=1,o=!1,a=0,u=Math.PI*2){super(),this.type="CylinderGeometry",this.parameters={radiusTop:t,radiusBottom:e,height:n,radialSegments:i,heightSegments:s,openEnded:o,thetaStart:a,thetaLength:u};let l=this;i=Math.floor(i),s=Math.floor(s);let c=[],h=[],f=[],d=[],x=0,g=[],p=n/2,m=0;M(),o===!1&&(t>0&&_(!0),e>0&&_(!1)),this.setIndex(c),this.setAttribute("position",new ct(h,3)),this.setAttribute("normal",new ct(f,3)),this.setAttribute("uv",new ct(d,2));function M(){let b=new k,S=new k,E=0,I=(e-t)/n;for(let R=0;R<=s;R++){let v=[],w=R/s,T=w*(e-t)+t;for(let P=0;P<=i;P++){let A=P/i,C=A*u+a,L=Math.sin(C),O=Math.cos(C);S.x=T*L,S.y=-w*n+p,S.z=T*O,h.push(S.x,S.y,S.z),b.set(L,I,O).normalize(),f.push(b.x,b.y,b.z),d.push(A,1-w),v.push(x++)}g.push(v)}for(let R=0;R<i;R++)for(let v=0;v<s;v++){let w=g[v][R],T=g[v+1][R],P=g[v+1][R+1],A=g[v][R+1];(t>0||v!==0)&&(c.push(w,T,A),E+=3),(e>0||v!==s-1)&&(c.push(T,P,A),E+=3)}l.addGroup(m,E,0),m+=E}function _(b){let S=x,E=new wt,I=new k,R=0,v=b===!0?t:e,w=b===!0?1:-1;for(let P=1;P<=i;P++)h.push(0,p*w,0),f.push(0,w,0),d.push(.5,.5),x++;let T=x;for(let P=0;P<=i;P++){let C=P/i*u+a,L=Math.cos(C),O=Math.sin(C);I.x=v*O,I.y=p*w,I.z=v*L,h.push(I.x,I.y,I.z),f.push(0,w,0),E.x=L*.5+.5,E.y=O*.5*w+.5,d.push(E.x,E.y),x++}for(let P=0;P<i;P++){let A=S+P,C=T+P;b===!0?c.push(C,C+1,A):c.push(C+1,C,A),R+=3}l.addGroup(m,R,b===!0?1:2),m+=R}}copy(t){return super.copy(t),this.parameters=Object.assign({},t.parameters),this}static fromJSON(t){return new r(t.radiusTop,t.radiusBottom,t.height,t.radialSegments,t.heightSegments,t.openEnded,t.thetaStart,t.thetaLength)}},Rn=class r extends It{constructor(t=1,e=1,n=32,i=1,s=!1,o=0,a=Math.PI*2){super(0,t,e,n,i,s,o,a),this.type="ConeGeometry",this.parameters={radius:t,height:e,radialSegments:n,heightSegments:i,openEnded:s,thetaStart:o,thetaLength:a}}static fromJSON(t){return new r(t.radius,t.height,t.radialSegments,t.heightSegments,t.openEnded,t.thetaStart,t.thetaLength)}};var Ce=class r extends Vt{constructor(t=1,e=32,n=16,i=0,s=Math.PI*2,o=0,a=Math.PI){super(),this.type="SphereGeometry",this.parameters={radius:t,widthSegments:e,heightSegments:n,phiStart:i,phiLength:s,thetaStart:o,thetaLength:a},e=Math.max(3,Math.floor(e)),n=Math.max(2,Math.floor(n));let u=Math.min(o+a,Math.PI),l=0,c=[],h=new k,f=new k,d=[],x=[],g=[],p=[];for(let m=0;m<=n;m++){let M=[],_=m/n,b=o+_*a,S=t*Math.cos(b),E=Math.sqrt(t*t-S*S),I=0;m===0&&o===0?I=.5/e:m===n&&u===Math.PI&&(I=-.5/e);for(let R=0;R<=e;R++){let v=R/e,w=i+v*s;h.x=-E*Math.cos(w),h.y=S,h.z=E*Math.sin(w),x.push(h.x,h.y,h.z),f.copy(h).normalize(),g.push(f.x,f.y,f.z),p.push(v+I,1-_),M.push(l++)}c.push(M)}for(let m=0;m<n;m++)for(let M=0;M<e;M++){let _=c[m][M+1],b=c[m][M],S=c[m+1][M],E=c[m+1][M+1];(m!==0||o>0)&&d.push(_,b,E),(m!==n-1||u<Math.PI)&&d.push(b,S,E)}this.setIndex(d),this.setAttribute("position",new ct(x,3)),this.setAttribute("normal",new ct(g,3)),this.setAttribute("uv",new ct(p,2))}copy(t){return super.copy(t),this.parameters=Object.assign({},t.parameters),this}static fromJSON(t){return new r(t.radius,t.widthSegments,t.heightSegments,t.phiStart,t.phiLength,t.thetaStart,t.thetaLength)}};var Cn=class r extends Vt{constructor(t=1,e=.4,n=12,i=48,s=Math.PI*2,o=0,a=Math.PI*2){super(),this.type="TorusGeometry",this.parameters={radius:t,tube:e,radialSegments:n,tubularSegments:i,arc:s,thetaStart:o,thetaLength:a},n=Math.floor(n),i=Math.floor(i);let u=[],l=[],c=[],h=[],f=new k,d=new k,x=new k;for(let g=0;g<=n;g++){let p=o+g/n*a;for(let m=0;m<=i;m++){let M=m/i*s;d.x=(t+e*Math.cos(p))*Math.cos(M),d.y=(t+e*Math.cos(p))*Math.sin(M),d.z=e*Math.sin(p),l.push(d.x,d.y,d.z),f.x=t*Math.cos(M),f.y=t*Math.sin(M),x.subVectors(d,f).normalize(),c.push(x.x,x.y,x.z),h.push(m/i),h.push(g/n)}}for(let g=1;g<=n;g++)for(let p=1;p<=i;p++){let m=(i+1)*g+p-1,M=(i+1)*(g-1)+p-1,_=(i+1)*(g-1)+p,b=(i+1)*g+p;u.push(m,M,b),u.push(M,_,b)}this.setIndex(u),this.setAttribute("position",new ct(l,3)),this.setAttribute("normal",new ct(c,3)),this.setAttribute("uv",new ct(h,2))}copy(t){return super.copy(t),this.parameters=Object.assign({},t.parameters),this}static fromJSON(t){return new r(t.radius,t.tube,t.radialSegments,t.tubularSegments,t.arc,t.thetaStart,t.thetaLength)}};function Js(r){let t={};for(let e in r){t[e]={};for(let n in r[e]){let i=r[e][n];if(Rs(i))i.isRenderTargetTexture?(Tt("UniformsUtils: Textures of render targets cannot be cloned via cloneUniforms() or mergeUniforms()."),t[e][n]=null):t[e][n]=i.clone();else if(Array.isArray(i))if(Rs(i[0])){let s=[];for(let o=0,a=i.length;o<a;o++)s[o]=i[o].clone();t[e][n]=s}else t[e][n]=i.slice();else t[e][n]=i}}return t}function Ht(r){let t={};for(let e=0;e<r.length;e++){let n=Js(r[e]);for(let i in n)t[i]=n[i]}return t}function Rs(r){return r&&(r.isColor||r.isMatrix3||r.isMatrix4||r.isVector2||r.isVector3||r.isVector4||r.isTexture||r.isQuaternion)}var In=class extends fi{constructor(t){super(),this.isMeshStandardMaterial=!0,this.type="MeshStandardMaterial",this.defines={STANDARD:""},this.color=new xt(16777215),this.roughness=1,this.metalness=0,this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.emissive=new xt(0),this.emissiveIntensity=1,this.emissiveMap=null,this.bumpMap=null,this.bumpScale=1,this.normalMap=null,this.normalMapType=qs,this.normalScale=new wt(1,1),this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.roughnessMap=null,this.metalnessMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new oe,this.envMapIntensity=1,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.flatShading=!1,this.fog=!0,this.setValues(t)}copy(t){return super.copy(t),this.defines={STANDARD:""},this.color.copy(t.color),this.roughness=t.roughness,this.metalness=t.metalness,this.map=t.map,this.lightMap=t.lightMap,this.lightMapIntensity=t.lightMapIntensity,this.aoMap=t.aoMap,this.aoMapIntensity=t.aoMapIntensity,this.emissive.copy(t.emissive),this.emissiveMap=t.emissiveMap,this.emissiveIntensity=t.emissiveIntensity,this.bumpMap=t.bumpMap,this.bumpScale=t.bumpScale,this.normalMap=t.normalMap,this.normalMapType=t.normalMapType,this.normalScale.copy(t.normalScale),this.displacementMap=t.displacementMap,this.displacementScale=t.displacementScale,this.displacementBias=t.displacementBias,this.roughnessMap=t.roughnessMap,this.metalnessMap=t.metalnessMap,this.alphaMap=t.alphaMap,this.envMap=t.envMap,this.envMapRotation.copy(t.envMapRotation),this.envMapIntensity=t.envMapIntensity,this.wireframe=t.wireframe,this.wireframeLinewidth=t.wireframeLinewidth,this.wireframeLinecap=t.wireframeLinecap,this.wireframeLinejoin=t.wireframeLinejoin,this.flatShading=t.flatShading,this.fog=t.fog,this}};function en(r,t){return!r||r.constructor===t?r:typeof t.BYTES_PER_ELEMENT=="number"?new t(r):Array.prototype.slice.call(r)}function ti(r){return r!==void 0&&r.inTangents!==void 0&&r.outTangents!==void 0}var Ie=class{constructor(t,e,n,i){this.parameterPositions=t,this._cachedIndex=0,this.resultBuffer=i!==void 0?i:new e.constructor(n),this.sampleValues=e,this.valueSize=n,this.settings=null,this.DefaultSettings_={}}evaluate(t){let e=this.parameterPositions,n=this._cachedIndex,i=e[n],s=e[n-1];t:{e:{let o;n:{i:if(!(t<i)){for(let a=n+2;;){if(i===void 0){if(t<s)break i;return n=e.length,this._cachedIndex=n,this.copySampleValue_(n-1)}if(n===a)break;if(s=i,i=e[++n],t<i)break e}o=e.length;break n}if(!(t>=s)){let a=e[1];t<a&&(n=2,s=a);for(let u=n-2;;){if(s===void 0)return this._cachedIndex=0,this.copySampleValue_(0);if(n===u)break;if(i=s,s=e[--n-1],t>=s)break e}o=n,n=0;break n}break t}for(;n<o;){let a=n+o>>>1;t<e[a]?o=a:n=a+1}if(i=e[n],s=e[n-1],s===void 0)return this._cachedIndex=0,this.copySampleValue_(0);if(i===void 0)return n=e.length,this._cachedIndex=n,this.copySampleValue_(n-1)}this._cachedIndex=n,this.intervalChanged_(n,s,i)}return this.interpolate_(n,s,t,i)}getSettings_(){return this.settings||this.DefaultSettings_}copySampleValue_(t){let e=this.resultBuffer,n=this.sampleValues,i=this.valueSize,s=t*i;for(let o=0;o!==i;++o)e[o]=n[s+o];return e}interpolate_(){throw new Error("THREE.Interpolant: Call to abstract method.")}intervalChanged_(){}},di=class extends Ie{constructor(t,e,n,i){super(t,e,n,i),this._weightPrev=-0,this._offsetPrev=-0,this._weightNext=-0,this._offsetNext=-0,this.DefaultSettings_={endingStart:pr,endingEnd:pr}}intervalChanged_(t,e,n){let i=this.parameterPositions,s=t-2,o=t+1,a=i[s],u=i[o];if(a===void 0)switch(this.getSettings_().endingStart){case mr:s=t,a=2*e-n;break;case gr:s=i.length-2,a=e+i[s]-i[s+1];break;default:s=t,a=n}if(u===void 0)switch(this.getSettings_().endingEnd){case mr:o=t,u=2*n-e;break;case gr:o=1,u=n+i[1]-i[0];break;default:o=t-1,u=e}let l=(n-e)*.5,c=this.valueSize;this._weightPrev=l/(e-a),this._weightNext=l/(u-n),this._offsetPrev=s*c,this._offsetNext=o*c}interpolate_(t,e,n,i){let s=this.resultBuffer,o=this.sampleValues,a=this.valueSize,u=t*a,l=u-a,c=this._offsetPrev,h=this._offsetNext,f=this._weightPrev,d=this._weightNext,x=(n-e)/(i-e),g=x*x,p=g*x,m=-f*p+2*f*g-f*x,M=(1+f)*p+(-1.5-2*f)*g+(-.5+f)*x+1,_=(-1-d)*p+(1.5+d)*g+.5*x,b=d*p-d*g;for(let S=0;S!==a;++S)s[S]=m*o[c+S]+M*o[l+S]+_*o[u+S]+b*o[h+S];return s}},pi=class extends Ie{constructor(t,e,n,i){super(t,e,n,i)}interpolate_(t,e,n,i){let s=this.resultBuffer,o=this.sampleValues,a=this.valueSize,u=t*a,l=u-a,c=(n-e)/(i-e),h=1-c;for(let f=0;f!==a;++f)s[f]=o[l+f]*h+o[u+f]*c;return s}},mi=class extends Ie{constructor(t,e,n,i){super(t,e,n,i)}interpolate_(t){return this.copySampleValue_(t-1)}},gi=class extends Ie{interpolate_(t,e,n,i){let s=this.resultBuffer,o=this.sampleValues,a=this.valueSize,u=t*a,l=u-a,c=this.inTangents,h=this.outTangents;if(!c||!h){let x=(n-e)/(i-e),g=1-x;for(let p=0;p!==a;++p)s[p]=o[l+p]*g+o[u+p]*x;return s}let f=a*2,d=t-1;for(let x=0;x!==a;++x){let g=o[l+x],p=o[u+x],m=d*f+x*2,M=h[m],_=h[m+1],b=t*f+x*2,S=c[b],E=c[b+1],I=Ha(n,e,M,S,i);s[x]=js(I,g,_,E,p)}return s}};function js(r,t,e,n,i){let s=1-r;return s*s*s*t+3*s*s*r*e+3*s*r*r*n+r*r*r*i}function Ba(r,t,e,n,i){let s=1-r;return 3*s*s*(e-t)+6*s*r*(n-e)+3*r*r*(i-n)}function Ha(r,t,e,n,i){let s=(r-t)/(i-t);for(let o=0;o<8;o++){let a=js(s,t,e,n,i)-r;if(Math.abs(a)<1e-10)break;let u=Ba(s,t,e,n,i);if(Math.abs(u)<1e-10)break;s=Math.max(0,Math.min(1,s-a/u))}return s}var Jt=class{constructor(t,e,n,i){if(t===void 0)throw new Error("THREE.KeyframeTrack: track name is undefined");if(e===void 0||e.length===0)throw new Error("THREE.KeyframeTrack: no keyframes in track named "+t);this.name=t,this.times=en(e,this.TimeBufferType),this.values=en(n,this.ValueBufferType),this.setInterpolation(i||this.DefaultInterpolation)}static toJSON(t){let e=t.constructor,n;if(e.toJSON!==this.toJSON)n=e.toJSON(t);else{n={name:t.name,times:en(t.times,Array),values:en(t.values,Array)};let i=t.getInterpolation();i!==t.DefaultInterpolation&&(n.interpolation=i),ti(t.settings)&&(n.settings={inTangents:en(t.settings.inTangents,Array),outTangents:en(t.settings.outTangents,Array)})}return n.type=t.ValueTypeName,n}InterpolantFactoryMethodDiscrete(t){return new mi(this.times,this.values,this.getValueSize(),t)}InterpolantFactoryMethodLinear(t){return new pi(this.times,this.values,this.getValueSize(),t)}InterpolantFactoryMethodSmooth(t){return new di(this.times,this.values,this.getValueSize(),t)}InterpolantFactoryMethodBezier(t){let e=new gi(this.times,this.values,this.getValueSize(),t);return this.settings&&(e.inTangents=this.settings.inTangents,e.outTangents=this.settings.outTangents),e}setInterpolation(t){let e;switch(t){case En:e=this.InterpolantFactoryMethodDiscrete;break;case oi:e=this.InterpolantFactoryMethodLinear;break;case ei:e=this.InterpolantFactoryMethodSmooth;break;case dr:e=this.InterpolantFactoryMethodBezier;break}if(e===void 0){let n="unsupported interpolation for "+this.ValueTypeName+" keyframe track named "+this.name;if(this.createInterpolant===void 0)if(t!==this.DefaultInterpolation)this.setInterpolation(this.DefaultInterpolation);else throw new Error(n);return Tt("KeyframeTrack:",n),this}return this.createInterpolant=e,this}getInterpolation(){switch(this.createInterpolant){case this.InterpolantFactoryMethodDiscrete:return En;case this.InterpolantFactoryMethodLinear:return oi;case this.InterpolantFactoryMethodSmooth:return ei;case this.InterpolantFactoryMethodBezier:return dr}}getValueSize(){return this.values.length/this.times.length}shift(t){if(t!==0){let e=this.times;for(let n=0,i=e.length;n!==i;++n)e[n]+=t;ti(this.settings)&&(Cs(this.settings.inTangents,t),Cs(this.settings.outTangents,t))}return this}scale(t){if(t!==1){let e=this.times;for(let n=0,i=e.length;n!==i;++n)e[n]*=t;ti(this.settings)&&(Is(this.settings.inTangents,t),Is(this.settings.outTangents,t))}return this}trim(t,e){let n=this.times,i=n.length,s=0,o=i-1;for(;s!==i&&n[s]<t;)++s;for(;o!==-1&&n[o]>e;)--o;if(++o,s!==0||o!==i){s>=o&&(o=Math.max(o,1),s=o-1);let a=this.getValueSize();this.times=n.slice(s,o),this.values=this.values.slice(s*a,o*a)}return this}validate(){let t=!0,e=this.getValueSize();e-Math.floor(e)!==0&&(St("KeyframeTrack: Invalid value size in track.",this),t=!1);let n=this.times,i=this.values,s=n.length;s===0&&(St("KeyframeTrack: Track is empty.",this),t=!1);let o=null;for(let a=0;a!==s;a++){let u=n[a];if(typeof u=="number"&&isNaN(u)){St("KeyframeTrack: Time is not a valid number.",this,a,u),t=!1;break}if(o!==null&&o>u){St("KeyframeTrack: Out of order keys.",this,a,u,o),t=!1;break}o=u}if(i!==void 0&&Ma(i))for(let a=0,u=i.length;a!==u;++a){let l=i[a];if(isNaN(l)){St("KeyframeTrack: Value is not a valid number.",this,a,l),t=!1;break}}return t}optimize(){let t=this.times.slice(),e=this.values.slice(),n=this.getValueSize(),i=this.getInterpolation()===ei,s=t.length-1,o=1;for(let a=1;a<s;++a){let u=!1,l=t[a],c=t[a+1];if(l!==c&&(a!==1||l!==t[0]))if(i)u=!0;else{let h=a*n,f=h-n,d=h+n;for(let x=0;x!==n;++x){let g=e[h+x];if(g!==e[f+x]||g!==e[d+x]){u=!0;break}}}if(u){if(a!==o){t[o]=t[a];let h=a*n,f=o*n;for(let d=0;d!==n;++d)e[f+d]=e[h+d]}++o}}if(s>0){t[o]=t[s];for(let a=s*n,u=o*n,l=0;l!==n;++l)e[u+l]=e[a+l];++o}return o!==t.length?(this.times=t.slice(0,o),this.values=e.slice(0,o*n)):(this.times=t,this.values=e),this}clone(){let t=this.times.slice(),e=this.values.slice(),n=this.constructor,i=new n(this.name,t,e);return i.createInterpolant=this.createInterpolant,ti(this.settings)&&(i.settings={inTangents:this.settings.inTangents.slice(),outTangents:this.settings.outTangents.slice()}),i}};function Cs(r,t){for(let e=0,n=r.length;e!==n;e+=2)r[e]+=t}function Is(r,t){for(let e=0,n=r.length;e!==n;e+=2)r[e]*=t}Jt.prototype.ValueTypeName="";Jt.prototype.TimeBufferType=Float32Array;Jt.prototype.ValueBufferType=Float32Array;Jt.prototype.DefaultInterpolation=oi;var Pe=class extends Jt{constructor(t,e,n){super(t,e,n)}};Pe.prototype.ValueTypeName="bool";Pe.prototype.ValueBufferType=Array;Pe.prototype.DefaultInterpolation=En;Pe.prototype.InterpolantFactoryMethodLinear=void 0;Pe.prototype.InterpolantFactoryMethodSmooth=void 0;var xi=class extends Jt{constructor(t,e,n,i){super(t,e,n,i)}};xi.prototype.ValueTypeName="color";var _i=class extends Jt{constructor(t,e,n,i){super(t,e,n,i)}};_i.prototype.ValueTypeName="number";var Mi=class extends Ie{constructor(t,e,n,i){super(t,e,n,i)}interpolate_(t,e,n,i){let s=this.resultBuffer,o=this.sampleValues,a=this.valueSize,u=(n-e)/(i-e),l=t*a;for(let c=l+a;l!==c;l+=4)Zt.slerpFlat(s,0,o,l-a,o,l,u);return s}},Pn=class extends Jt{constructor(t,e,n,i){super(t,e,n,i)}InterpolantFactoryMethodLinear(t){return new Mi(this.times,this.values,this.getValueSize(),t)}};Pn.prototype.ValueTypeName="quaternion";Pn.prototype.InterpolantFactoryMethodSmooth=void 0;var Le=class extends Jt{constructor(t,e,n){super(t,e,n)}};Le.prototype.ValueTypeName="string";Le.prototype.ValueBufferType=Array;Le.prototype.DefaultInterpolation=En;Le.prototype.InterpolantFactoryMethodLinear=void 0;Le.prototype.InterpolantFactoryMethodSmooth=void 0;var yi=class extends Jt{constructor(t,e,n,i){super(t,e,n,i)}};yi.prototype.ValueTypeName="vector";var bi=class{constructor(t,e,n){let i=this,s=!1,o=0,a=0,u,l=[];this.onStart=void 0,this.onLoad=t,this.onProgress=e,this.onError=n,this._abortController=null,this.itemStart=function(c){a++,s===!1&&i.onStart!==void 0&&i.onStart(c,o,a),s=!0},this.itemEnd=function(c){o++,i.onProgress!==void 0&&i.onProgress(c,o,a),o===a&&(s=!1,i.onLoad!==void 0&&i.onLoad())},this.itemError=function(c){i.onError!==void 0&&i.onError(c)},this.resolveURL=function(c){return c=c.normalize("NFC"),u?u(c):c},this.setURLModifier=function(c){return u=c,this},this.addHandler=function(c,h){return l.push(c,h),this},this.removeHandler=function(c){let h=l.indexOf(c);return h!==-1&&l.splice(h,2),this},this.getHandler=function(c){for(let h=0,f=l.length;h<f;h+=2){let d=l[h],x=l[h+1];if(d.global&&(d.lastIndex=0),d.test(c))return x}return null},this.abort=function(){return this.abortController.abort(),this._abortController=null,this}}get abortController(){return this._abortController||(this._abortController=new AbortController),this._abortController}},$s=new bi,vi=class{constructor(t){this.manager=t!==void 0?t:$s,this.crossOrigin="anonymous",this.withCredentials=!1,this.path="",this.resourcePath="",this.requestHeader={},this.priority="auto",this.cache="default",typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe",{detail:this}))}load(){}loadAsync(t,e){let n=this;return new Promise(function(i,s){n.load(t,i,e,s)})}parse(){}setCrossOrigin(t){return this.crossOrigin=t,this}setWithCredentials(t){return this.withCredentials=t,this}setPath(t){return this.path=t,this}setResourcePath(t){return this.resourcePath=t,this}setRequestHeader(t){return this.requestHeader=t,this}setPriority(t){return this.priority=t,this}setCache(t){return this.cache=t,this}abort(){return this}};vi.DEFAULT_MATERIAL_NAME="__DEFAULT";var Nr="\\[\\]\\.:\\/",Ga=new RegExp("["+Nr+"]","g"),Dr="[^"+Nr+"]",Va="[^"+Nr.replace("\\.","")+"]",Wa=/((?:WC+[\/:])*)/.source.replace("WC",Dr),qa=/(WCOD+)?/.source.replace("WCOD",Va),Xa=/(?:\.(WC+)(?:\[(.+)\])?)?/.source.replace("WC",Dr),Ya=/\.(WC+)(?:\[(.+)\])?/.source.replace("WC",Dr),Ka=new RegExp("^"+Wa+qa+Xa+Ya+"$"),Za=["material","materials","bones","map"],br=class{constructor(t,e,n){let i=n||bt.parseTrackName(e);this._targetGroup=t,this._bindings=t.subscribe_(e,i)}getValue(t,e){this.bind();let n=this._targetGroup.nCachedObjects_,i=this._bindings[n];i!==void 0&&i.getValue(t,e)}setValue(t,e){let n=this._bindings;for(let i=this._targetGroup.nCachedObjects_,s=n.length;i!==s;++i)n[i].setValue(t,e)}bind(){let t=this._bindings;for(let e=this._targetGroup.nCachedObjects_,n=t.length;e!==n;++e)t[e].bind()}unbind(){let t=this._bindings;for(let e=this._targetGroup.nCachedObjects_,n=t.length;e!==n;++e)t[e].unbind()}},bt=class r{constructor(t,e,n){this.path=e,this.parsedPath=n||r.parseTrackName(e),this.node=r.findNode(t,this.parsedPath.nodeName),this.rootNode=t,this.getValue=this._getValue_unbound,this.setValue=this._setValue_unbound}static create(t,e,n){return t&&t.isAnimationObjectGroup?new r.Composite(t,e,n):new r(t,e,n)}static sanitizeNodeName(t){return t.replace(/\s/g,"_").replace(Ga,"")}static parseTrackName(t){let e=Ka.exec(t);if(e===null)throw new Error("THREE.PropertyBinding: Cannot parse trackName: "+t);let n={nodeName:e[2],objectName:e[3],objectIndex:e[4],propertyName:e[5],propertyIndex:e[6]},i=n.nodeName&&n.nodeName.lastIndexOf(".");if(i!==void 0&&i!==-1){let s=n.nodeName.substring(i+1);Za.indexOf(s)!==-1&&(n.nodeName=n.nodeName.substring(0,i),n.objectName=s)}if(n.propertyName===null||n.propertyName.length===0)throw new Error("THREE.PropertyBinding: can not parse propertyName from trackName: "+t);return n}static findNode(t,e){if(e===void 0||e===""||e==="."||e===-1||e===t.name||e===t.uuid)return t;if(t.skeleton){let n=t.skeleton.getBoneByName(e);if(n!==void 0)return n}if(t.children){let n=function(s){for(let o=0;o<s.length;o++){let a=s[o];if(a.name===e||a.uuid===e)return a;let u=n(a.children);if(u)return u}return null},i=n(t.children);if(i)return i}return null}_getValue_unavailable(){}_setValue_unavailable(){}_getValue_direct(t,e){t[e]=this.targetObject[this.propertyName]}_getValue_array(t,e){let n=this.resolvedProperty;for(let i=0,s=n.length;i!==s;++i)t[e++]=n[i]}_getValue_arrayElement(t,e){t[e]=this.resolvedProperty[this.propertyIndex]}_getValue_toArray(t,e){this.resolvedProperty.toArray(t,e)}_setValue_direct(t,e){this.targetObject[this.propertyName]=t[e]}_setValue_direct_setNeedsUpdate(t,e){this.targetObject[this.propertyName]=t[e],this.targetObject.needsUpdate=!0}_setValue_direct_setMatrixWorldNeedsUpdate(t,e){this.targetObject[this.propertyName]=t[e],this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_array(t,e){let n=this.resolvedProperty;for(let i=0,s=n.length;i!==s;++i)n[i]=t[e++]}_setValue_array_setNeedsUpdate(t,e){let n=this.resolvedProperty;for(let i=0,s=n.length;i!==s;++i)n[i]=t[e++];this.targetObject.needsUpdate=!0}_setValue_array_setMatrixWorldNeedsUpdate(t,e){let n=this.resolvedProperty;for(let i=0,s=n.length;i!==s;++i)n[i]=t[e++];this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_arrayElement(t,e){this.resolvedProperty[this.propertyIndex]=t[e]}_setValue_arrayElement_setNeedsUpdate(t,e){this.resolvedProperty[this.propertyIndex]=t[e],this.targetObject.needsUpdate=!0}_setValue_arrayElement_setMatrixWorldNeedsUpdate(t,e){this.resolvedProperty[this.propertyIndex]=t[e],this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_fromArray(t,e){this.resolvedProperty.fromArray(t,e)}_setValue_fromArray_setNeedsUpdate(t,e){this.resolvedProperty.fromArray(t,e),this.targetObject.needsUpdate=!0}_setValue_fromArray_setMatrixWorldNeedsUpdate(t,e){this.resolvedProperty.fromArray(t,e),this.targetObject.matrixWorldNeedsUpdate=!0}_getValue_unbound(t,e){this.bind(),this.getValue(t,e)}_setValue_unbound(t,e){this.bind(),this.setValue(t,e)}bind(){let t=this.node,e=this.parsedPath,n=e.objectName,i=e.propertyName,s=e.propertyIndex;if(t||(t=r.findNode(this.rootNode,e.nodeName),this.node=t),this.getValue=this._getValue_unavailable,this.setValue=this._setValue_unavailable,!t){Tt("PropertyBinding: No target node found for track: "+this.path+".");return}if(n){let l=e.objectIndex;switch(n){case"materials":if(!t.material){St("PropertyBinding: Can not bind to material as node does not have a material.",this);return}if(!t.material.materials){St("PropertyBinding: Can not bind to material.materials as node.material does not have a materials array.",this);return}t=t.material.materials;break;case"bones":if(!t.skeleton){St("PropertyBinding: Can not bind to bones as node does not have a skeleton.",this);return}t=t.skeleton.bones;for(let c=0;c<t.length;c++)if(t[c].name===l){l=c;break}break;case"map":if("map"in t){t=t.map;break}if(!t.material){St("PropertyBinding: Can not bind to material as node does not have a material.",this);return}if(!t.material.map){St("PropertyBinding: Can not bind to material.map as node.material does not have a map.",this);return}t=t.material.map;break;default:if(t[n]===void 0){St("PropertyBinding: Can not bind to objectName of node undefined.",this);return}t=t[n]}if(l!==void 0){if(t[l]===void 0){St("PropertyBinding: Trying to bind to objectIndex of objectName, but is undefined.",this,t);return}t=t[l]}}let o=t[i];if(o===void 0){let l=e.nodeName;St("PropertyBinding: Trying to update property for track: "+l+"."+i+" but it wasn't found.",t);return}let a=this.Versioning.None;this.targetObject=t,t.isMaterial===!0?a=this.Versioning.NeedsUpdate:t.isObject3D===!0&&(a=this.Versioning.MatrixWorldNeedsUpdate);let u=this.BindingType.Direct;if(s!==void 0){if(i==="morphTargetInfluences"){if(!t.geometry){St("PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.",this);return}if(!t.geometry.morphAttributes){St("PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.morphAttributes.",this);return}t.morphTargetDictionary[s]!==void 0&&(s=t.morphTargetDictionary[s])}u=this.BindingType.ArrayElement,this.resolvedProperty=o,this.propertyIndex=s}else o.fromArray!==void 0&&o.toArray!==void 0?(u=this.BindingType.HasFromToArray,this.resolvedProperty=o):Array.isArray(o)?(u=this.BindingType.EntireArray,this.resolvedProperty=o):this.propertyName=i;this.getValue=this.GetterByBindingType[u],this.setValue=this.SetterByBindingTypeAndVersioning[u][a]}unbind(){this.node=null,this.getValue=this._getValue_unbound,this.setValue=this._setValue_unbound}};bt.Composite=br;bt.prototype.BindingType={Direct:0,EntireArray:1,ArrayElement:2,HasFromToArray:3};bt.prototype.Versioning={None:0,NeedsUpdate:1,MatrixWorldNeedsUpdate:2};bt.prototype.GetterByBindingType=[bt.prototype._getValue_direct,bt.prototype._getValue_array,bt.prototype._getValue_arrayElement,bt.prototype._getValue_toArray];bt.prototype.SetterByBindingTypeAndVersioning=[[bt.prototype._setValue_direct,bt.prototype._setValue_direct_setNeedsUpdate,bt.prototype._setValue_direct_setMatrixWorldNeedsUpdate],[bt.prototype._setValue_array,bt.prototype._setValue_array_setNeedsUpdate,bt.prototype._setValue_array_setMatrixWorldNeedsUpdate],[bt.prototype._setValue_arrayElement,bt.prototype._setValue_arrayElement_setNeedsUpdate,bt.prototype._setValue_arrayElement_setMatrixWorldNeedsUpdate],[bt.prototype._setValue_fromArray,bt.prototype._setValue_fromArray_setNeedsUpdate,bt.prototype._setValue_fromArray_setMatrixWorldNeedsUpdate]];var z0=new Float32Array(1);var kr=class kr{constructor(t,e,n,i){this.elements=[1,0,0,1],t!==void 0&&this.set(t,e,n,i)}identity(){return this.set(1,0,0,1),this}fromArray(t,e=0){for(let n=0;n<4;n++)this.elements[n]=t[n+e];return this}set(t,e,n,i){let s=this.elements;return s[0]=t,s[2]=e,s[1]=n,s[3]=i,this}};kr.prototype.isMatrix2=!0;var vr=kr;typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("register",{detail:{revision:"187"}}));typeof window<"u"&&(window.__THREE__?Tt("WARNING: Multiple instances of Three.js being imported."):window.__THREE__="187");var $a=`#ifdef USE_ALPHAHASH
	if ( diffuseColor.a < getAlphaHashThreshold( vPosition ) ) discard;
#endif`,Qa=`#ifdef USE_ALPHAHASH
	const float ALPHA_HASH_SCALE = 0.05;
	float hash2D( vec2 value ) {
		return fract( 1.0e4 * sin( 17.0 * value.x + 0.1 * value.y ) * ( 0.1 + abs( sin( 13.0 * value.y + value.x ) ) ) );
	}
	float hash3D( vec3 value ) {
		return hash2D( vec2( hash2D( value.xy ), value.z ) );
	}
	float getAlphaHashThreshold( vec3 position ) {
		float maxDeriv = max(
			length( dFdx( position.xyz ) ),
			length( dFdy( position.xyz ) )
		);
		float pixScale = 1.0 / ( ALPHA_HASH_SCALE * maxDeriv );
		vec2 pixScales = vec2(
			exp2( floor( log2( pixScale ) ) ),
			exp2( ceil( log2( pixScale ) ) )
		);
		vec2 alpha = vec2(
			hash3D( floor( pixScales.x * position.xyz ) ),
			hash3D( floor( pixScales.y * position.xyz ) )
		);
		float lerpFactor = fract( log2( pixScale ) );
		float x = ( 1.0 - lerpFactor ) * alpha.x + lerpFactor * alpha.y;
		float a = min( lerpFactor, 1.0 - lerpFactor );
		vec3 cases = vec3(
			x * x / ( 2.0 * a * ( 1.0 - a ) ),
			( x - 0.5 * a ) / ( 1.0 - a ),
			1.0 - ( ( 1.0 - x ) * ( 1.0 - x ) / ( 2.0 * a * ( 1.0 - a ) ) )
		);
		float threshold = ( x < ( 1.0 - a ) )
			? ( ( x < a ) ? cases.x : cases.y )
			: cases.z;
		return clamp( threshold , 1.0e-6, 1.0 );
	}
#endif`,tl=`#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).g;
#endif`,el=`#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`,nl=`#ifdef USE_ALPHATEST
	#ifdef ALPHA_TO_COVERAGE
	diffuseColor.a = smoothstep( alphaTest, alphaTest + fwidth( diffuseColor.a ), diffuseColor.a );
	if ( diffuseColor.a == 0.0 ) discard;
	#else
	if ( diffuseColor.a < alphaTest ) discard;
	#endif
#endif`,il=`#ifdef USE_ALPHATEST
	uniform float alphaTest;
#endif`,rl=`#ifdef USE_AOMAP
	float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;
	reflectedLight.indirectDiffuse *= ambientOcclusion;
	#if defined( USE_CLEARCOAT ) 
		clearcoatSpecularIndirect *= ambientOcclusion;
	#endif
	#if defined( USE_SHEEN ) 
		sheenSpecularIndirect *= ambientOcclusion;
	#endif
	#if defined( USE_ENVMAP ) && defined( STANDARD )
		float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
		reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNV, ambientOcclusion, material.roughness );
	#endif
#endif`,sl=`#ifdef USE_AOMAP
	uniform sampler2D aoMap;
	uniform float aoMapIntensity;
#endif`,ol=`#ifdef USE_BATCHING
	#if ! defined( GL_ANGLE_multi_draw )
	#define gl_DrawID _gl_DrawID
	uniform int _gl_DrawID;
	#endif
	uniform highp sampler2D batchingTexture;
	uniform highp usampler2D batchingIdTexture;
	mat4 getBatchingMatrix( const in float i ) {
		int size = textureSize( batchingTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( batchingTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( batchingTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( batchingTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( batchingTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
	float getIndirectIndex( const in int i ) {
		int size = textureSize( batchingIdTexture, 0 ).x;
		int x = i % size;
		int y = i / size;
		return float( texelFetch( batchingIdTexture, ivec2( x, y ), 0 ).r );
	}
#endif
#ifdef USE_BATCHING_COLOR
	uniform sampler2D batchingColorTexture;
	vec4 getBatchingColor( const in float i ) {
		int size = textureSize( batchingColorTexture, 0 ).x;
		int j = int( i );
		int x = j % size;
		int y = j / size;
		return texelFetch( batchingColorTexture, ivec2( x, y ), 0 );
	}
#endif`,al=`#ifdef USE_BATCHING
	mat4 batchingMatrix = getBatchingMatrix( getIndirectIndex( gl_DrawID ) );
#endif`,ll=`vec3 transformed = vec3( position );
#ifdef USE_ALPHAHASH
	vPosition = vec3( position );
#endif`,cl=`vec3 objectNormal = vec3( normal );
#ifdef USE_TANGENT
	vec3 objectTangent = vec3( tangent.xyz );
#endif`,ul=`float G_BlinnPhong_Implicit( ) {
	return 0.25;
}
float D_BlinnPhong( const in float shininess, const in float dotNH ) {
	return RECIPROCAL_PI * ( shininess * 0.5 + 1.0 ) * pow( dotNH, shininess );
}
vec3 BRDF_BlinnPhong( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in vec3 specularColor, const in float shininess ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( specularColor, 1.0, dotVH );
	float G = G_BlinnPhong_Implicit( );
	float D = D_BlinnPhong( shininess, dotNH );
	return F * ( G * D );
} // validated`,hl=`#ifdef USE_IRIDESCENCE
	const mat3 XYZ_TO_REC709 = mat3(
		 3.2404542, -0.9692660,  0.0556434,
		-1.5371385,  1.8760108, -0.2040259,
		-0.4985314,  0.0415560,  1.0572252
	);
	vec3 Fresnel0ToIor( vec3 fresnel0 ) {
		vec3 sqrtF0 = sqrt( fresnel0 );
		return ( vec3( 1.0 ) + sqrtF0 ) / ( vec3( 1.0 ) - sqrtF0 );
	}
	vec3 IorToFresnel0( vec3 transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - vec3( incidentIor ) ) / ( transmittedIor + vec3( incidentIor ) ) );
	}
	float IorToFresnel0( float transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - incidentIor ) / ( transmittedIor + incidentIor ));
	}
	vec3 evalSensitivity( float OPD, vec3 shift ) {
		float phase = 2.0 * PI * OPD * 1.0e-9;
		vec3 val = vec3( 5.4856e-13, 4.4201e-13, 5.2481e-13 );
		vec3 pos = vec3( 1.6810e+06, 1.7953e+06, 2.2084e+06 );
		vec3 var = vec3( 4.3278e+09, 9.3046e+09, 6.6121e+09 );
		vec3 xyz = val * sqrt( 2.0 * PI * var ) * cos( pos * phase + shift ) * exp( - pow2( phase ) * var );
		xyz.x += 9.7470e-14 * sqrt( 2.0 * PI * 4.5282e+09 ) * cos( 2.2399e+06 * phase + shift[ 0 ] ) * exp( - 4.5282e+09 * pow2( phase ) );
		xyz /= 1.0685e-7;
		vec3 rgb = XYZ_TO_REC709 * xyz;
		return rgb;
	}
	vec3 evalIridescence( float outsideIOR, float eta2, float cosTheta1, float thinFilmThickness, vec3 baseF0 ) {
		vec3 I;
		float iridescenceIOR = mix( outsideIOR, eta2, smoothstep( 0.0, 0.03, thinFilmThickness ) );
		float sinTheta2Sq = pow2( outsideIOR / iridescenceIOR ) * ( 1.0 - pow2( cosTheta1 ) );
		float cosTheta2Sq = 1.0 - sinTheta2Sq;
		if ( cosTheta2Sq < 0.0 ) {
			return vec3( 1.0 );
		}
		float cosTheta2 = sqrt( cosTheta2Sq );
		float R0 = IorToFresnel0( iridescenceIOR, outsideIOR );
		float R12 = F_Schlick( R0, 1.0, cosTheta1 );
		float T121 = 1.0 - R12;
		float phi12 = 0.0;
		if ( iridescenceIOR < outsideIOR ) phi12 = PI;
		float phi21 = PI - phi12;
		vec3 baseIOR = Fresnel0ToIor( clamp( baseF0, 0.0, 0.9999 ) );		vec3 R1 = IorToFresnel0( baseIOR, iridescenceIOR );
		vec3 R23 = F_Schlick( R1, 1.0, cosTheta2 );
		vec3 phi23 = vec3( 0.0 );
		if ( baseIOR[ 0 ] < iridescenceIOR ) phi23[ 0 ] = PI;
		if ( baseIOR[ 1 ] < iridescenceIOR ) phi23[ 1 ] = PI;
		if ( baseIOR[ 2 ] < iridescenceIOR ) phi23[ 2 ] = PI;
		float OPD = 2.0 * iridescenceIOR * thinFilmThickness * cosTheta2;
		vec3 phi = vec3( phi21 ) + phi23;
		vec3 R123 = clamp( R12 * R23, 1e-5, 0.9999 );
		vec3 r123 = sqrt( R123 );
		vec3 Rs = pow2( T121 ) * R23 / ( vec3( 1.0 ) - R123 );
		vec3 C0 = R12 + Rs;
		I = C0;
		vec3 Cm = Rs - T121;
		for ( int m = 1; m <= 2; ++ m ) {
			Cm *= r123;
			vec3 Sm = 2.0 * evalSensitivity( float( m ) * OPD, float( m ) * phi );
			I += Cm * Sm;
		}
		return max( I, vec3( 0.0 ) );
	}
#endif`,fl=`#ifdef USE_BUMPMAP
	uniform sampler2D bumpMap;
	uniform float bumpScale;
	vec2 dHdxy_fwd() {
		vec2 dSTdx = dFdx( vBumpMapUv );
		vec2 dSTdy = dFdy( vBumpMapUv );
		float Hll = bumpScale * texture2D( bumpMap, vBumpMapUv ).x;
		float dBx = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdx ).x - Hll;
		float dBy = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdy ).x - Hll;
		return vec2( dBx, dBy );
	}
	vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {
		vec3 vSigmaX = normalize( dFdx( surf_pos.xyz ) );
		vec3 vSigmaY = normalize( dFdy( surf_pos.xyz ) );
		vec3 vN = surf_norm;
		vec3 R1 = cross( vSigmaY, vN );
		vec3 R2 = cross( vN, vSigmaX );
		float fDet = dot( vSigmaX, R1 ) * faceDirection;
		vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
		return normalize( abs( fDet ) * surf_norm - vGrad );
	}
#endif`,dl=`#if NUM_CLIPPING_PLANES > 0
	vec4 plane;
	#ifdef ALPHA_TO_COVERAGE
		float distanceToPlane, distanceGradient;
		float clipOpacity = 1.0;
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
			distanceGradient = fwidth( distanceToPlane ) / 2.0;
			clipOpacity *= smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			if ( clipOpacity == 0.0 ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			float unionClipOpacity = 1.0;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
				distanceGradient = fwidth( distanceToPlane ) / 2.0;
				unionClipOpacity *= 1.0 - smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			}
			#pragma unroll_loop_end
			clipOpacity *= 1.0 - unionClipOpacity;
		#endif
		diffuseColor.a *= clipOpacity;
		if ( diffuseColor.a == 0.0 ) discard;
	#else
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			if ( dot( vClipPosition, plane.xyz ) > plane.w ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			bool clipped = true;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				clipped = ( dot( vClipPosition, plane.xyz ) > plane.w ) && clipped;
			}
			#pragma unroll_loop_end
			if ( clipped ) discard;
		#endif
	#endif
#endif`,pl=`#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
	uniform vec4 clippingPlanes[ NUM_CLIPPING_PLANES ];
#endif`,ml=`#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
#endif`,gl=`#if NUM_CLIPPING_PLANES > 0
	vClipPosition = - mvPosition.xyz;
#endif`,xl=`#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
	diffuseColor *= vColor;
#endif`,_l=`#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
	varying vec4 vColor;
#endif`,Ml=`#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	varying vec4 vColor;
#endif`,yl=`#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	vColor = vec4( 1.0 );
#endif
#ifdef USE_COLOR_ALPHA
	vColor *= color;
#elif defined( USE_COLOR )
	vColor.rgb *= color;
#endif
#ifdef USE_INSTANCING_COLOR
	vColor.rgb *= instanceColor.rgb;
#endif
#ifdef USE_BATCHING_COLOR
	vColor *= getBatchingColor( getIndirectIndex( gl_DrawID ) );
#endif`,bl=`#define PI 3.141592653589793
#define PI2 6.283185307179586
#define PI_HALF 1.5707963267948966
#define RECIPROCAL_PI 0.3183098861837907
#define RECIPROCAL_PI2 0.15915494309189535
#define EPSILON 1e-6
#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
#define whiteComplement( a ) ( 1.0 - saturate( a ) )
float pow2( const in float x ) { return x*x; }
vec3 pow2( const in vec3 x ) { return x*x; }
float pow3( const in float x ) { return x*x*x; }
float pow4( const in float x ) { float x2 = x*x; return x2*x2; }
float max3( const in vec3 v ) { return max( max( v.x, v.y ), v.z ); }
float average( const in vec3 v ) { return dot( v, vec3( 0.3333333 ) ); }
highp float rand( const in vec2 uv ) {
	const highp float a = 12.9898, b = 78.233, c = 43758.5453;
	highp float dt = dot( uv.xy, vec2( a,b ) ), sn = mod( dt, PI );
	return fract( sin( sn ) * c );
}
#ifdef HIGH_PRECISION
	float precisionSafeLength( vec3 v ) { return length( v ); }
#else
	float precisionSafeLength( vec3 v ) {
		float maxComponent = max3( abs( v ) );
		return length( v / maxComponent ) * maxComponent;
	}
#endif
struct IncidentLight {
	vec3 color;
	vec3 direction;
	bool visible;
};
struct ReflectedLight {
	vec3 directDiffuse;
	vec3 directSpecular;
	vec3 indirectDiffuse;
	vec3 indirectSpecular;
};
#ifdef USE_ALPHAHASH
	varying vec3 vPosition;
#endif
vec3 transformDirection( in vec3 dir, in mat4 matrix ) {
	return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );
}
#define inverseTransformDirection transformDirectionByInverseViewMatrix
vec3 transformNormalByInverseViewMatrix( in vec3 normal, in mat4 viewMatrix ) {
	return normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
}
vec3 transformDirectionByInverseViewMatrix( in vec3 dir, in mat4 viewMatrix ) {
	return normalize( ( vec4( dir, 0.0 ) * viewMatrix ).xyz );
}
bool isPerspectiveMatrix( mat4 m ) {
	return m[ 2 ][ 3 ] == - 1.0;
}
vec2 equirectUv( in vec3 dir ) {
	float u = atan( dir.z, dir.x ) * RECIPROCAL_PI2 + 0.5;
	float v = asin( clamp( dir.y, - 1.0, 1.0 ) ) * RECIPROCAL_PI + 0.5;
	return vec2( u, v );
}
vec3 BRDF_Lambert( const in vec3 diffuseColor ) {
	return RECIPROCAL_PI * diffuseColor;
}
vec3 F_Schlick( const in vec3 f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
}
float F_Schlick( const in float f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
} // validated`,vl=`vec3 transformedNormal = objectNormal;
#ifdef USE_TANGENT
	vec3 transformedTangent = objectTangent;
#endif
#ifdef USE_BATCHING
	mat3 bm = mat3( batchingMatrix );
	transformedNormal /= vec3( dot( bm[ 0 ], bm[ 0 ] ), dot( bm[ 1 ], bm[ 1 ] ), dot( bm[ 2 ], bm[ 2 ] ) );
	transformedNormal = bm * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = bm * transformedTangent;
	#endif
#endif
#ifdef USE_INSTANCING
	mat3 im = mat3( instanceMatrix );
	transformedNormal /= vec3( dot( im[ 0 ], im[ 0 ] ), dot( im[ 1 ], im[ 1 ] ), dot( im[ 2 ], im[ 2 ] ) );
	transformedNormal = im * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = im * transformedTangent;
	#endif
#endif
transformedNormal = normalMatrix * transformedNormal;
#ifdef FLIP_SIDED
	transformedNormal = - transformedNormal;
#endif
#ifdef USE_TANGENT
	transformedTangent = ( modelViewMatrix * vec4( transformedTangent, 0.0 ) ).xyz;
#endif`,Sl=`#ifdef USE_DISPLACEMENTMAP
	uniform sampler2D displacementMap;
	uniform float displacementScale;
	uniform float displacementBias;
#endif`,wl=`#ifdef USE_DISPLACEMENTMAP
	transformed += normalize( objectNormal ) * ( texture2D( displacementMap, vDisplacementMapUv ).x * displacementScale + displacementBias );
#endif`,El=`#ifdef USE_EMISSIVEMAP
	vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
	#ifdef DECODE_VIDEO_TEXTURE_EMISSIVE
		emissiveColor = sRGBTransferEOTF( emissiveColor );
	#endif
	totalEmissiveRadiance *= emissiveColor.rgb;
#endif`,Tl=`#ifdef USE_EMISSIVEMAP
	uniform sampler2D emissiveMap;
#endif`,Al="gl_FragColor = linearToOutputTexel( gl_FragColor );",Rl=`vec4 LinearTransferOETF( in vec4 value ) {
	return value;
}
vec4 sRGBTransferEOTF( in vec4 value ) {
	return vec4( mix( pow( value.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), value.rgb * 0.0773993808, vec3( lessThanEqual( value.rgb, vec3( 0.04045 ) ) ) ), value.a );
}
vec4 sRGBTransferOETF( in vec4 value ) {
	return vec4( mix( pow( value.rgb, vec3( 0.41666 ) ) * 1.055 - vec3( 0.055 ), value.rgb * 12.92, vec3( lessThanEqual( value.rgb, vec3( 0.0031308 ) ) ) ), value.a );
}`,Cl=`#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vec3 cameraToFrag;
		if ( isOrthographic ) {
			cameraToFrag = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToFrag = normalize( vWorldPosition - cameraPosition );
		}
		vec3 worldNormal = transformNormalByInverseViewMatrix( normal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vec3 reflectVec = reflect( cameraToFrag, worldNormal );
		#else
			vec3 reflectVec = refract( cameraToFrag, worldNormal, refractionRatio );
		#endif
	#else
		vec3 reflectVec = vReflect;
	#endif
	#ifdef ENVMAP_TYPE_CUBE
		vec4 envColor = textureCube( envMap, envMapRotation * reflectVec );
		#ifdef ENVMAP_BLENDING_MULTIPLY
			outgoingLight = mix( outgoingLight, outgoingLight * envColor.xyz, specularStrength * reflectivity );
		#elif defined( ENVMAP_BLENDING_MIX )
			outgoingLight = mix( outgoingLight, envColor.xyz, specularStrength * reflectivity );
		#elif defined( ENVMAP_BLENDING_ADD )
			outgoingLight += envColor.xyz * specularStrength * reflectivity;
		#endif
	#endif
#endif`,Il=`#ifdef USE_ENVMAP
	uniform float envMapIntensity;
	uniform mat3 envMapRotation;
	uniform samplerCube envMap;
	#ifdef ENVMAP_TYPE_PMREM
		float roughnessToMip( const in float roughness ) {
			float r = clamp( roughness, 0.0, 1.0 );
			return ENVMAP_MAX_LOD * r * ( 2.0 - r );
		}
	#endif
#endif`,Pl=`#ifdef USE_ENVMAP
	uniform float reflectivity;
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS
		varying vec3 vWorldPosition;
		uniform float refractionRatio;
	#else
		varying vec3 vReflect;
	#endif
#endif`,Ll=`#ifdef USE_ENVMAP
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS
		
		varying vec3 vWorldPosition;
	#else
		varying vec3 vReflect;
		uniform float refractionRatio;
	#endif
#endif`,Nl=`#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vWorldPosition = worldPosition.xyz;
	#else
		vec3 cameraToVertex;
		if ( isOrthographic ) {
			cameraToVertex = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToVertex = normalize( worldPosition.xyz - cameraPosition );
		}
		vec3 worldNormal = transformNormalByInverseViewMatrix( transformedNormal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vReflect = reflect( cameraToVertex, worldNormal );
		#else
			vReflect = refract( cameraToVertex, worldNormal, refractionRatio );
		#endif
	#endif
#endif`,Dl=`#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
#endif`,Fl=`#ifdef USE_FOG
	varying float vFogDepth;
#endif`,zl=`#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`,Ol=`#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif`,Ul=`#ifdef USE_GRADIENTMAP
	uniform sampler2D gradientMap;
#endif
vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
	float dotNL = dot( normal, lightDirection );
	vec2 coord = vec2( dotNL * 0.5 + 0.5, 0.0 );
	#ifdef USE_GRADIENTMAP
		return vec3( texture2D( gradientMap, coord ).r );
	#else
		vec2 fw = fwidth( coord ) * 0.5;
		return mix( vec3( 0.7 ), vec3( 1.0 ), smoothstep( 0.7 - fw.x, 0.7 + fw.x, coord.x ) );
	#endif
}`,kl=`#ifdef USE_LIGHTMAP
	uniform sampler2D lightMap;
	uniform float lightMapIntensity;
#endif`,Bl=`LambertMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularStrength = specularStrength;`,Hl=`varying vec3 vViewPosition;
struct LambertMaterial {
	vec3 diffuseColor;
	float specularStrength;
};
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Lambert
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Lambert`,Gl=`uniform bool receiveShadow;
uniform vec3 ambientLightColor;
#if defined( USE_LIGHT_PROBES )
	uniform vec3 lightProbe[ 9 ];
#endif
vec3 shGetIrradianceAt( in vec3 normal, in vec3 shCoefficients[ 9 ] ) {
	float x = normal.x, y = normal.y, z = normal.z;
	vec3 result = shCoefficients[ 0 ] * 0.886227;
	result += shCoefficients[ 1 ] * 2.0 * 0.511664 * y;
	result += shCoefficients[ 2 ] * 2.0 * 0.511664 * z;
	result += shCoefficients[ 3 ] * 2.0 * 0.511664 * x;
	result += shCoefficients[ 4 ] * 2.0 * 0.429043 * x * y;
	result += shCoefficients[ 5 ] * 2.0 * 0.429043 * y * z;
	result += shCoefficients[ 6 ] * ( 0.743125 * z * z - 0.247708 );
	result += shCoefficients[ 7 ] * 2.0 * 0.429043 * x * z;
	result += shCoefficients[ 8 ] * 0.429043 * ( x * x - y * y );
	return result;
}
vec3 getLightProbeIrradiance( const in vec3 lightProbe[ 9 ], const in vec3 normal ) {
	vec3 worldNormal = transformNormalByInverseViewMatrix( normal, viewMatrix );
	vec3 irradiance = shGetIrradianceAt( worldNormal, lightProbe );
	return irradiance;
}
vec3 getAmbientLightIrradiance( const in vec3 ambientLightColor ) {
	vec3 irradiance = ambientLightColor;
	return irradiance;
}
float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {
	float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );
	if ( cutoffDistance > 0.0 ) {
		distanceFalloff *= pow2( saturate( 1.0 - pow4( lightDistance / cutoffDistance ) ) );
	}
	return distanceFalloff;
}
float getSpotAttenuation( const in float coneCosine, const in float penumbraCosine, const in float angleCosine ) {
	return smoothstep( coneCosine, penumbraCosine, angleCosine );
}
#if NUM_SUN_LIGHTS > 0
	struct SunLight {
		vec3 direction;
		vec3 color;
	};
	uniform SunLight sunLights[ NUM_SUN_LIGHTS ];
	void getSunLightInfo( const in SunLight sunLight, out IncidentLight light ) {
		light.color = sunLight.color;
		light.direction = sunLight.direction;
		light.visible = true;
	}
#endif
#if NUM_DIR_LIGHTS > 0
	struct DirectionalLight {
		vec3 direction;
		vec3 color;
	};
	uniform DirectionalLight directionalLights[ NUM_DIR_LIGHTS ];
	void getDirectionalLightInfo( const in DirectionalLight directionalLight, out IncidentLight light ) {
		light.color = directionalLight.color;
		light.direction = directionalLight.direction;
		light.visible = true;
	}
#endif
#if NUM_POINT_LIGHTS > 0
	struct PointLight {
		vec3 position;
		vec3 color;
		float distance;
		float decay;
	};
	uniform PointLight pointLights[ NUM_POINT_LIGHTS ];
	void getPointLightInfo( const in PointLight pointLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = pointLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float lightDistance = length( lVector );
		light.color = pointLight.color;
		light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );
		light.visible = ( light.color != vec3( 0.0 ) );
	}
#endif
#if NUM_SPOT_LIGHTS > 0
	struct SpotLight {
		vec3 position;
		vec3 direction;
		vec3 color;
		float distance;
		float decay;
		float coneCos;
		float penumbraCos;
	};
	uniform SpotLight spotLights[ NUM_SPOT_LIGHTS ];
	void getSpotLightInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = spotLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float angleCos = dot( light.direction, spotLight.direction );
		float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );
		if ( spotAttenuation > 0.0 ) {
			float lightDistance = length( lVector );
			light.color = spotLight.color * spotAttenuation;
			light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );
			light.visible = ( light.color != vec3( 0.0 ) );
		} else {
			light.color = vec3( 0.0 );
			light.visible = false;
		}
	}
#endif
#if NUM_RECT_AREA_LIGHTS > 0
	struct RectAreaLight {
		vec3 color;
		vec3 position;
		vec3 halfWidth;
		vec3 halfHeight;
	};
	uniform sampler2D ltc_1;	uniform sampler2D ltc_2;
	uniform RectAreaLight rectAreaLights[ NUM_RECT_AREA_LIGHTS ];
#endif
#if NUM_HEMI_LIGHTS > 0
	struct HemisphereLight {
		vec3 direction;
		vec3 skyColor;
		vec3 groundColor;
	};
	uniform HemisphereLight hemisphereLights[ NUM_HEMI_LIGHTS ];
	vec3 getHemisphereLightIrradiance( const in HemisphereLight hemiLight, const in vec3 normal ) {
		float dotNL = dot( normal, hemiLight.direction );
		float hemiDiffuseWeight = 0.5 * dotNL + 0.5;
		vec3 irradiance = mix( hemiLight.groundColor, hemiLight.skyColor, hemiDiffuseWeight );
		return irradiance;
	}
#endif
#include <lightprobes_pars_fragment>`,Vl=`#ifdef USE_ENVMAP
	vec3 getIBLIrradiance( const in vec3 normal ) {
		#ifdef ENVMAP_TYPE_PMREM
			vec3 worldNormal = transformNormalByInverseViewMatrix( normal, viewMatrix );
			vec4 envMapColor = textureLod( envMap, envMapRotation * worldNormal, ENVMAP_MAX_LOD );
			return PI * envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
		#ifdef ENVMAP_TYPE_PMREM
			vec3 reflectVec = reflect( - viewDir, normal );
			reflectVec = normalize( mix( reflectVec, normal, pow4( roughness ) ) );
			reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );
			vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );
			return envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	#ifdef USE_RETROREFLECTION
		vec3 getIBLRetroRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
			#ifdef ENVMAP_TYPE_PMREM
				vec3 retroVec = normalize( mix( viewDir, normal, pow4( roughness ) ) );
				retroVec = transformDirectionByInverseViewMatrix( retroVec, viewMatrix );
				vec4 envMapColor = textureLod( envMap, envMapRotation * retroVec, roughnessToMip( roughness ) );
				return envMapColor.rgb * envMapIntensity;
			#else
				return vec3( 0.0 );
			#endif
		}
	#endif
	#ifdef USE_ANISOTROPY
		vec3 getIBLAnisotropyRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {
			#ifdef ENVMAP_TYPE_PMREM
				vec3 bentNormal = cross( bitangent, viewDir );
				bentNormal = normalize( cross( bentNormal, bitangent ) );
				bentNormal = normalize( mix( bentNormal, normal, pow2( pow2( 1.0 - anisotropy * ( 1.0 - roughness ) ) ) ) );
				return getIBLRadiance( viewDir, bentNormal, roughness );
			#else
				return vec3( 0.0 );
			#endif
		}
		#ifdef USE_RETROREFLECTION
			vec3 getIBLAnisotropyRetroRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {
				#ifdef ENVMAP_TYPE_PMREM
					vec3 bentNormal = cross( bitangent, viewDir );
					bentNormal = normalize( cross( bentNormal, bitangent ) );
					bentNormal = normalize( mix( bentNormal, normal, pow2( pow2( 1.0 - anisotropy * ( 1.0 - roughness ) ) ) ) );
					return getIBLRetroRadiance( viewDir, bentNormal, roughness );
				#else
					return vec3( 0.0 );
				#endif
			}
		#endif
	#endif
#endif`,Wl=`ToonMaterial material;
material.diffuseColor = diffuseColor.rgb;`,ql=`varying vec3 vViewPosition;
struct ToonMaterial {
	vec3 diffuseColor;
};
void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 irradiance = getGradientIrradiance( geometryNormal, directLight.direction ) * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Toon
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Toon`,Xl=`BlinnPhongMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularColor = specular;
material.specularShininess = shininess;
material.specularStrength = specularStrength;`,Yl=`varying vec3 vViewPosition;
struct BlinnPhongMaterial {
	vec3 diffuseColor;
	vec3 specularColor;
	float specularShininess;
	float specularStrength;
};
void RE_Direct_BlinnPhong( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
	reflectedLight.directSpecular += irradiance * BRDF_BlinnPhong( directLight.direction, geometryViewDir, geometryNormal, material.specularColor, material.specularShininess ) * material.specularStrength;
}
void RE_IndirectDiffuse_BlinnPhong( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_BlinnPhong
#define RE_IndirectDiffuse		RE_IndirectDiffuse_BlinnPhong`,Kl=`PhysicalMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.diffuseContribution = diffuseColor.rgb * ( 1.0 - metalnessFactor );
material.metalness = metalnessFactor;
vec3 dxy = max( abs( dFdx( nonPerturbedNormal ) ), abs( dFdy( nonPerturbedNormal ) ) );
float geometryRoughness = max( max( dxy.x, dxy.y ), dxy.z );
material.roughness = max( roughnessFactor, 0.045 );
material.roughness += geometryRoughness;
material.roughness = min( material.roughness, 1.0 );
#ifdef USE_DIFFUSE_ROUGHNESS
	float diffuseRoughnessFactor = diffuseRoughness;
	#ifdef USE_DIFFUSE_ROUGHNESSMAP
		diffuseRoughnessFactor *= texture2D( diffuseRoughnessMap, vDiffuseRoughnessMapUv ).r;
	#endif
	material.diffuseRoughness = saturate( diffuseRoughnessFactor );
#endif
#ifdef IOR
	material.ior = ior;
	#ifdef USE_SPECULAR
		float specularIntensityFactor = specularIntensity;
		vec3 specularColorFactor = specularColor;
		#ifdef USE_SPECULAR_COLORMAP
			specularColorFactor *= texture2D( specularColorMap, vSpecularColorMapUv ).rgb;
		#endif
		#ifdef USE_SPECULAR_INTENSITYMAP
			specularIntensityFactor *= texture2D( specularIntensityMap, vSpecularIntensityMapUv ).a;
		#endif
		material.specularF90 = mix( specularIntensityFactor, 1.0, metalnessFactor );
	#else
		float specularIntensityFactor = 1.0;
		vec3 specularColorFactor = vec3( 1.0 );
		material.specularF90 = 1.0;
	#endif
	material.specularColor = min( pow2( ( material.ior - 1.0 ) / ( material.ior + 1.0 ) ) * specularColorFactor, vec3( 1.0 ) ) * specularIntensityFactor;
	material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, metalnessFactor );
#else
	material.specularColor = vec3( 0.04 );
	material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, metalnessFactor );
	material.specularF90 = 1.0;
#endif
#ifdef USE_CLEARCOAT
	material.clearcoat = clearcoat;
	material.clearcoatRoughness = clearcoatRoughness;
	material.clearcoatF0 = vec3( 0.04 );
	material.clearcoatF90 = 1.0;
	#ifdef USE_CLEARCOATMAP
		material.clearcoat *= texture2D( clearcoatMap, vClearcoatMapUv ).x;
	#endif
	#ifdef USE_CLEARCOAT_ROUGHNESSMAP
		material.clearcoatRoughness *= texture2D( clearcoatRoughnessMap, vClearcoatRoughnessMapUv ).y;
	#endif
	material.clearcoat = saturate( material.clearcoat );	material.clearcoatRoughness = max( material.clearcoatRoughness, 0.045 );
	material.clearcoatRoughness += geometryRoughness;
	material.clearcoatRoughness = min( material.clearcoatRoughness, 1.0 );
#endif
#ifdef USE_DISPERSION
	material.dispersion = dispersion;
#endif
#ifdef USE_RETROREFLECTION
	material.retroreflectivity = retroreflectivity;
#endif
#ifdef USE_IRIDESCENCE
	material.iridescence = iridescence;
	material.iridescenceIOR = iridescenceIOR;
	#ifdef USE_IRIDESCENCEMAP
		material.iridescence *= texture2D( iridescenceMap, vIridescenceMapUv ).r;
	#endif
	#ifdef USE_IRIDESCENCE_THICKNESSMAP
		material.iridescenceThickness = (iridescenceThicknessMaximum - iridescenceThicknessMinimum) * texture2D( iridescenceThicknessMap, vIridescenceThicknessMapUv ).g + iridescenceThicknessMinimum;
	#else
		material.iridescenceThickness = iridescenceThicknessMaximum;
	#endif
#endif
#ifdef USE_SHEEN
	material.sheenColor = sheenColor;
	#ifdef USE_SHEEN_COLORMAP
		material.sheenColor *= texture2D( sheenColorMap, vSheenColorMapUv ).rgb;
	#endif
	material.sheenRoughness = clamp( sheenRoughness, 0.0001, 1.0 );
	#ifdef USE_SHEEN_ROUGHNESSMAP
		material.sheenRoughness *= texture2D( sheenRoughnessMap, vSheenRoughnessMapUv ).a;
	#endif
#endif
#ifdef USE_ANISOTROPY
	#ifdef USE_ANISOTROPYMAP
		mat2 anisotropyMat = mat2( anisotropyVector.x, anisotropyVector.y, - anisotropyVector.y, anisotropyVector.x );
		vec3 anisotropyPolar = texture2D( anisotropyMap, vAnisotropyMapUv ).rgb;
		vec2 anisotropyV = anisotropyMat * normalize( 2.0 * anisotropyPolar.rg - vec2( 1.0 ) ) * anisotropyPolar.b;
	#else
		vec2 anisotropyV = anisotropyVector;
	#endif
	material.anisotropy = length( anisotropyV );
	if( material.anisotropy == 0.0 ) {
		anisotropyV = vec2( 1.0, 0.0 );
	} else {
		anisotropyV /= material.anisotropy;
		material.anisotropy = saturate( material.anisotropy );
	}
	material.alphaT = mix( pow2( material.roughness ), 1.0, pow2( material.anisotropy ) );
	material.anisotropyT = tbn[ 0 ] * anisotropyV.x + tbn[ 1 ] * anisotropyV.y;
	material.anisotropyB = tbn[ 1 ] * anisotropyV.x - tbn[ 0 ] * anisotropyV.y;
#endif`,Zl=`uniform sampler2D dfgLUT;
struct PhysicalMaterial {
	vec3 diffuseColor;
	vec3 diffuseContribution;
	vec3 specularColor;
	vec3 specularColorBlended;
	float roughness;
	float metalness;
	float specularF90;
	float dispersion;
	vec2 dfg;
	vec3 multiScatteringCompensation;
	#ifdef USE_DIFFUSE_ROUGHNESS
		float diffuseRoughness;
	#endif
	#ifdef USE_RETROREFLECTION
		float retroreflectivity;
	#endif
	#ifdef USE_CLEARCOAT
		float clearcoat;
		float clearcoatRoughness;
		vec3 clearcoatF0;
		float clearcoatF90;
	#endif
	#ifdef USE_IRIDESCENCE
		float iridescence;
		float iridescenceIOR;
		float iridescenceThickness;
		vec3 iridescenceFresnel;
		vec3 iridescenceF0Dielectric;
		vec3 iridescenceF0Metallic;
	#endif
	#ifdef USE_SHEEN
		vec3 sheenColor;
		float sheenRoughness;
	#endif
	#ifdef IOR
		float ior;
	#endif
	#ifdef USE_TRANSMISSION
		float transmission;
		float transmissionAlpha;
		float thickness;
		float attenuationDistance;
		vec3 attenuationColor;
	#endif
	#ifdef USE_ANISOTROPY
		float anisotropy;
		float alphaT;
		vec3 anisotropyT;
		vec3 anisotropyB;
	#endif
};
vec3 clearcoatSpecularDirect = vec3( 0.0 );
vec3 clearcoatSpecularIndirect = vec3( 0.0 );
vec3 sheenSpecularDirect = vec3( 0.0 );
vec3 sheenSpecularIndirect = vec3(0.0 );
vec3 Schlick_to_F0( const in vec3 f, const in float f90, const in float dotVH ) {
    float x = clamp( 1.0 - dotVH, 0.0, 1.0 );
    float x2 = x * x;
    float x5 = clamp( x * x2 * x2, 0.0, 0.9999 );
    return ( f - vec3( f90 ) * x5 ) / ( 1.0 - x5 );
}
#ifdef USE_DIFFUSE_ROUGHNESS
	const float EON_EPSILON = 1e-7;
	float FON_DirectionalAlbedo( const in float mu, const in float roughness, const in float A ) {
		float muComp = 1.0 - mu;
		float gOverPi = muComp * ( 0.0571085289 + muComp * ( 0.491881867 + muComp * ( - 0.332181442 + muComp * 0.0714429953 ) ) );
		return A * ( 1.0 + roughness * gOverPi );
	}
	vec3 BRDF_EON( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in vec3 diffuseColor, const in float roughness ) {
		vec3 rho = saturate( diffuseColor );
		if ( roughness <= EON_EPSILON ) return BRDF_Lambert( rho );
		float dotNL = saturate( dot( normal, lightDir ) );
		float dotNV = saturate( dot( normal, viewDir ) );
		float s = dot( lightDir, viewDir ) - dotNL * dotNV;
		float sOverT = ( s > 0.0 ) ? s / max( max( dotNL, dotNV ), EON_EPSILON ) : s;
		float A = 1.0 / ( 1.0 + ( 0.5 - 2.0 / ( 3.0 * PI ) ) * roughness );
		vec3 singleScatter = rho * RECIPROCAL_PI * A * ( 1.0 + roughness * sOverT );
		float averageAlbedo = A * ( 1.0 + ( 2.0 / 3.0 - 28.0 / ( 15.0 * PI ) ) * roughness );
		float albedoV = FON_DirectionalAlbedo( dotNV, roughness, A );
		float albedoL = FON_DirectionalAlbedo( dotNL, roughness, A );
		vec3 rhoMultiScatter = rho * rho * averageAlbedo / max( vec3( EON_EPSILON ), vec3( 1.0 ) - rho * ( 1.0 - averageAlbedo ) );
		vec3 multiScatter = rhoMultiScatter * RECIPROCAL_PI
			* max( EON_EPSILON, 1.0 - albedoV )
			* max( EON_EPSILON, 1.0 - albedoL )
			/ max( EON_EPSILON, 1.0 - averageAlbedo );
		return singleScatter + multiScatter;
	}
	vec3 EON_DirectionalAlbedo( const in vec3 diffuseColor, const in float roughness, const in float dotNV ) {
		vec3 rho = saturate( diffuseColor );
		if ( roughness <= EON_EPSILON ) return rho;
		float A = 1.0 / ( 1.0 + ( 0.5 - 2.0 / ( 3.0 * PI ) ) * roughness );
		float directionalAlbedo = FON_DirectionalAlbedo( dotNV, roughness, A );
		float averageAlbedo = A * ( 1.0 + ( 2.0 / 3.0 - 28.0 / ( 15.0 * PI ) ) * roughness );
		vec3 rhoMultiScatter = rho * rho * averageAlbedo / max( vec3( EON_EPSILON ), vec3( 1.0 ) - rho * ( 1.0 - averageAlbedo ) );
		return rho * directionalAlbedo + rhoMultiScatter * ( 1.0 - directionalAlbedo );
	}
#endif
float V_GGX_SmithCorrelated( const in float alpha, const in float dotNL, const in float dotNV ) {
	float a2 = pow2( alpha );
	float gv = dotNL * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNV ) );
	float gl = dotNV * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNL ) );
	return 0.5 / max( gv + gl, EPSILON );
}
float D_GGX( const in float alpha, const in float dotNH ) {
	float a2 = pow2( alpha );
	float denom = pow2( dotNH ) * ( a2 - 1.0 ) + 1.0;
	return RECIPROCAL_PI * a2 / pow2( denom );
}
#ifdef USE_ANISOTROPY
	float V_GGX_SmithCorrelated_Anisotropic( const in float alphaT, const in float alphaB, const in float dotTV, const in float dotBV, const in float dotTL, const in float dotBL, const in float dotNV, const in float dotNL ) {
		float gv = dotNL * length( vec3( alphaT * dotTV, alphaB * dotBV, dotNV ) );
		float gl = dotNV * length( vec3( alphaT * dotTL, alphaB * dotBL, dotNL ) );
		return 0.5 / max( gv + gl, EPSILON );
	}
	float D_GGX_Anisotropic( const in float alphaT, const in float alphaB, const in float dotNH, const in float dotTH, const in float dotBH ) {
		float a2 = alphaT * alphaB;
		highp vec3 v = vec3( alphaB * dotTH, alphaT * dotBH, a2 * dotNH );
		highp float v2 = dot( v, v );
		float w2 = a2 / v2;
		return RECIPROCAL_PI * a2 * pow2 ( w2 );
	}
#endif
#ifdef USE_CLEARCOAT
	vec3 BRDF_GGX_Clearcoat( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material) {
		vec3 f0 = material.clearcoatF0;
		float f90 = material.clearcoatF90;
		float roughness = max( material.clearcoatRoughness, 0.045 );
		float alpha = pow2( roughness );
		vec3 halfDir = normalize( lightDir + viewDir );
		float dotNL = saturate( dot( normal, lightDir ) );
		float dotNV = saturate( dot( normal, viewDir ) );
		float dotNH = saturate( dot( normal, halfDir ) );
		float dotVH = saturate( dot( viewDir, halfDir ) );
		vec3 F = F_Schlick( f0, f90, dotVH );
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
		return F * ( V * D );
	}
#endif
vec3 BRDF_GGX( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material ) {
	vec3 f0 = material.specularColorBlended;
	float f90 = material.specularF90;
	float roughness = max( material.roughness, 0.045 );
	float alpha = pow2( roughness );
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( f0, f90, dotVH );
	#ifdef USE_IRIDESCENCE
		F = mix( F, material.iridescenceFresnel, material.iridescence );
	#endif
	#ifdef USE_ANISOTROPY
		float dotTL = dot( material.anisotropyT, lightDir );
		float dotTV = dot( material.anisotropyT, viewDir );
		float dotTH = dot( material.anisotropyT, halfDir );
		float dotBL = dot( material.anisotropyB, lightDir );
		float dotBV = dot( material.anisotropyB, viewDir );
		float dotBH = dot( material.anisotropyB, halfDir );
		float alphaT = max( material.alphaT, alpha );
		float V = V_GGX_SmithCorrelated_Anisotropic( alphaT, alpha, dotTV, dotBV, dotTL, dotBL, dotNV, dotNL );
		float D = D_GGX_Anisotropic( alphaT, alpha, dotNH, dotTH, dotBH );
	#else
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
	#endif
	return F * ( V * D );
}
vec2 LTC_Uv( const in vec3 N, const in vec3 V, const in float roughness ) {
	const float LUT_SIZE = 64.0;
	const float LUT_SCALE = ( LUT_SIZE - 1.0 ) / LUT_SIZE;
	const float LUT_BIAS = 0.5 / LUT_SIZE;
	float dotNV = saturate( dot( N, V ) );
	vec2 uv = vec2( roughness, sqrt( 1.0 - dotNV ) );
	uv = uv * LUT_SCALE + LUT_BIAS;
	return uv;
}
float LTC_ClippedSphereFormFactor( const in vec3 f ) {
	float l = length( f );
	return max( ( l * l + f.z ) / ( l + 1.0 ), 0.0 );
}
vec3 LTC_EdgeVectorFormFactor( const in vec3 v1, const in vec3 v2 ) {
	float x = dot( v1, v2 );
	float y = abs( x );
	float a = 0.8543985 + ( 0.4965155 + 0.0145206 * y ) * y;
	float b = 3.4175940 + ( 4.1616724 + y ) * y;
	float v = a / b;
	float theta_sintheta = ( x > 0.0 ) ? v : 0.5 * inversesqrt( max( 1.0 - x * x, 1e-7 ) ) - v;
	return cross( v1, v2 ) * theta_sintheta;
}
vec3 LTC_Evaluate( const in vec3 N, const in vec3 V, const in vec3 P, const in mat3 mInv, const in vec3 rectCoords[ 4 ] ) {
	vec3 v1 = rectCoords[ 1 ] - rectCoords[ 0 ];
	vec3 v2 = rectCoords[ 3 ] - rectCoords[ 0 ];
	vec3 lightNormal = cross( v1, v2 );
	if( dot( lightNormal, P - rectCoords[ 0 ] ) < 0.0 ) return vec3( 0.0 );
	vec3 T1, T2;
	T1 = normalize( V - N * dot( V, N ) );
	T2 = - cross( N, T1 );
	mat3 mat = mInv * transpose( mat3( T1, T2, N ) );
	vec3 coords[ 4 ];
	coords[ 0 ] = mat * ( rectCoords[ 0 ] - P );
	coords[ 1 ] = mat * ( rectCoords[ 1 ] - P );
	coords[ 2 ] = mat * ( rectCoords[ 2 ] - P );
	coords[ 3 ] = mat * ( rectCoords[ 3 ] - P );
	coords[ 0 ] = normalize( coords[ 0 ] );
	coords[ 1 ] = normalize( coords[ 1 ] );
	coords[ 2 ] = normalize( coords[ 2 ] );
	coords[ 3 ] = normalize( coords[ 3 ] );
	vec3 vectorFormFactor = vec3( 0.0 );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 0 ], coords[ 1 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 1 ], coords[ 2 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 2 ], coords[ 3 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 3 ], coords[ 0 ] );
	float result = LTC_ClippedSphereFormFactor( vectorFormFactor );
	return vec3( result );
}
#if defined( USE_SHEEN )
float D_Charlie( float roughness, float dotNH ) {
	float alpha = pow2( roughness );
	float invAlpha = 1.0 / alpha;
	float cos2h = dotNH * dotNH;
	float sin2h = max( 1.0 - cos2h, 0.0078125 );
	return ( 2.0 + invAlpha ) * pow( sin2h, invAlpha * 0.5 ) / ( 2.0 * PI );
}
float V_Neubelt( float dotNV, float dotNL ) {
	return saturate( 1.0 / ( 4.0 * ( dotNL + dotNV - dotNL * dotNV ) ) );
}
vec3 BRDF_Sheen( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, vec3 sheenColor, const in float sheenRoughness ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float D = D_Charlie( sheenRoughness, dotNH );
	float V = V_Neubelt( dotNV, dotNL );
	return sheenColor * ( D * V );
}
#endif
float IBLSheenBRDF( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	float r2 = roughness * roughness;
	float rInv = 1.0 / ( roughness + 0.1 );
	float a = -1.9362 + 1.0678 * roughness + 0.4573 * r2 - 0.8469 * rInv;
	float b = -0.6014 + 0.5538 * roughness - 0.4670 * r2 - 0.1255 * rInv;
	float DG = exp( a * dotNV + b );
	return saturate( DG );
}
vec3 EnvironmentBRDF( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	vec2 fab = texture2D( dfgLUT, vec2( roughness, dotNV ) ).rg;
	return specularColor * fab.x + specularF90 * fab.y;
}
#ifdef USE_IRIDESCENCE
void computeMultiscatteringIridescence( const in vec2 fab, const in vec3 specularColor, const in float specularF90, const in float iridescence, const in vec3 iridescenceF0, inout vec3 singleScatter, inout vec3 multiScatter ) {
#else
void computeMultiscattering( const in vec2 fab, const in vec3 specularColor, const in float specularF90, inout vec3 singleScatter, inout vec3 multiScatter ) {
#endif
	#ifdef USE_IRIDESCENCE
		vec3 Fr = mix( specularColor, iridescenceF0, iridescence );
	#else
		vec3 Fr = specularColor;
	#endif
	vec3 FssEss = Fr * fab.x + specularF90 * fab.y;
	float Ess = fab.x + fab.y;
	float Ems = 1.0 - Ess;
	vec3 Favg = Fr + ( 1.0 - Fr ) * 0.047619;	vec3 Fms = FssEss * Favg / ( 1.0 - Ems * Favg );
	singleScatter += FssEss;
	multiScatter += Fms * Ems;
}
#if NUM_RECT_AREA_LIGHTS > 0
	void RE_Direct_RectArea_Physical( const in RectAreaLight rectAreaLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
		vec3 normal = geometryNormal;
		vec3 viewDir = geometryViewDir;
		vec3 position = geometryPosition;
		vec3 lightPos = rectAreaLight.position;
		vec3 halfWidth = rectAreaLight.halfWidth;
		vec3 halfHeight = rectAreaLight.halfHeight;
		vec3 lightColor = rectAreaLight.color;
		float roughness = material.roughness;
		vec3 rectCoords[ 4 ];
		rectCoords[ 0 ] = lightPos + halfWidth - halfHeight;		rectCoords[ 1 ] = lightPos - halfWidth - halfHeight;
		rectCoords[ 2 ] = lightPos - halfWidth + halfHeight;
		rectCoords[ 3 ] = lightPos + halfWidth + halfHeight;
		vec2 uv = LTC_Uv( normal, viewDir, roughness );
		vec4 t1 = texture2D( ltc_1, uv );
		vec4 t2 = texture2D( ltc_2, uv );
		mat3 mInv = mat3(
			vec3( t1.x, 0, t1.y ),
			vec3(    0, 1,    0 ),
			vec3( t1.z, 0, t1.w )
		);
		vec3 fresnel = ( material.specularColorBlended * t2.x + ( material.specularF90 - material.specularColorBlended ) * t2.y );
		reflectedLight.directSpecular += lightColor * fresnel * LTC_Evaluate( normal, viewDir, position, mInv, rectCoords );
		reflectedLight.directDiffuse += lightColor * material.diffuseContribution * LTC_Evaluate( normal, viewDir, position, mat3( 1.0 ), rectCoords );
		#ifdef USE_CLEARCOAT
			vec3 Ncc = geometryClearcoatNormal;
			vec2 uvClearcoat = LTC_Uv( Ncc, viewDir, material.clearcoatRoughness );
			vec4 t1Clearcoat = texture2D( ltc_1, uvClearcoat );
			vec4 t2Clearcoat = texture2D( ltc_2, uvClearcoat );
			mat3 mInvClearcoat = mat3(
				vec3( t1Clearcoat.x, 0, t1Clearcoat.y ),
				vec3(             0, 1,             0 ),
				vec3( t1Clearcoat.z, 0, t1Clearcoat.w )
			);
			vec3 fresnelClearcoat = material.clearcoatF0 * t2Clearcoat.x + ( material.clearcoatF90 - material.clearcoatF0 ) * t2Clearcoat.y;
			clearcoatSpecularDirect += lightColor * fresnelClearcoat * LTC_Evaluate( Ncc, viewDir, position, mInvClearcoat, rectCoords );
		#endif
	}
#endif
void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	#ifdef USE_CLEARCOAT
		float dotNLcc = saturate( dot( geometryClearcoatNormal, directLight.direction ) );
		vec3 ccIrradiance = dotNLcc * directLight.color;
		clearcoatSpecularDirect += ccIrradiance * BRDF_GGX_Clearcoat( directLight.direction, geometryViewDir, geometryClearcoatNormal, material );
	#endif
	#ifdef USE_SHEEN
 
 		sheenSpecularDirect += irradiance * BRDF_Sheen( directLight.direction, geometryViewDir, geometryNormal, material.sheenColor, material.sheenRoughness );
 
 		float sheenAlbedoV = IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
 		float sheenAlbedoL = IBLSheenBRDF( geometryNormal, directLight.direction, material.sheenRoughness );
 
 		float sheenEnergyComp = 1.0 - max3( material.sheenColor ) * max( sheenAlbedoV, sheenAlbedoL );
 
 		irradiance *= sheenEnergyComp;
 
 	#endif
	vec3 specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );
	#ifdef USE_RETROREFLECTION
		vec3 retroViewDir = reflect( - geometryViewDir, geometryNormal );
		vec3 retroSpecularBRDF = BRDF_GGX( directLight.direction, retroViewDir, geometryNormal, material );
		specularBRDF = mix( specularBRDF, retroSpecularBRDF, saturate( material.retroreflectivity ) );
	#endif
	reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;
	vec3 halfDir = normalize( directLight.direction + geometryViewDir );
	float dotVH = saturate( dot( geometryViewDir, halfDir ) );
	vec3 F = F_Schlick( material.specularColor, material.specularF90, dotVH );
	#ifdef USE_RETROREFLECTION
		vec3 retroHalfDir = normalize( directLight.direction + retroViewDir );
		float dotRetroVH = saturate( dot( retroViewDir, retroHalfDir ) );
		vec3 retroF = F_Schlick( material.specularColor, material.specularF90, dotRetroVH );
		F = mix( F, retroF, saturate( material.retroreflectivity ) );
	#endif
	#ifdef USE_DIFFUSE_ROUGHNESS
		vec3 diffuseBRDF = BRDF_EON( directLight.direction, geometryViewDir, geometryNormal, material.diffuseColor, material.diffuseRoughness ) * ( 1.0 - material.metalness );
	#else
		vec3 diffuseBRDF = BRDF_Lambert( material.diffuseContribution );
	#endif
	reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );
}
void RE_IndirectDiffuse_Physical( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 singleScattering = vec3( 0.0 );
	vec3 multiScattering = vec3( 0.0 );
	#ifdef USE_IRIDESCENCE
		computeMultiscatteringIridescence( material.dfg, material.specularColor, material.specularF90, material.iridescence, material.iridescenceF0Dielectric, singleScattering, multiScattering );
	#else
		computeMultiscattering( material.dfg, material.specularColor, material.specularF90, singleScattering, multiScattering );
	#endif
	#ifdef USE_DIFFUSE_ROUGHNESS
		float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
		vec3 diffuseAlbedo = EON_DirectionalAlbedo( material.diffuseColor, material.diffuseRoughness, dotNV ) * ( 1.0 - material.metalness );
		vec3 diffuse = irradiance * RECIPROCAL_PI * diffuseAlbedo * ( 1.0 - singleScattering - multiScattering );
	#else
		vec3 diffuse = irradiance * BRDF_Lambert( material.diffuseContribution ) * ( 1.0 - singleScattering - multiScattering );
	#endif
	#ifdef USE_SHEEN
		float sheenAlbedo = IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
		sheenSpecularIndirect += irradiance * material.sheenColor * sheenAlbedo * RECIPROCAL_PI;
		float sheenEnergyComp = 1.0 - max3( material.sheenColor ) * sheenAlbedo;
		diffuse *= sheenEnergyComp;
	#endif
	reflectedLight.indirectDiffuse += diffuse;
}
void RE_IndirectSpecular_Physical( const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
	#ifdef USE_CLEARCOAT
		clearcoatSpecularIndirect += clearcoatRadiance * EnvironmentBRDF( geometryClearcoatNormal, geometryViewDir, material.clearcoatF0, material.clearcoatF90, material.clearcoatRoughness );
	#endif
	#ifdef USE_SHEEN
		sheenSpecularIndirect += irradiance * material.sheenColor * IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness ) * RECIPROCAL_PI;
 	#endif
	vec3 singleScatteringDielectric = vec3( 0.0 );
	vec3 multiScatteringDielectric = vec3( 0.0 );
	vec3 singleScatteringMetallic = vec3( 0.0 );
	vec3 multiScatteringMetallic = vec3( 0.0 );
	#ifdef USE_IRIDESCENCE
		computeMultiscatteringIridescence( material.dfg, material.specularColor, material.specularF90, material.iridescence, material.iridescenceF0Dielectric, singleScatteringDielectric, multiScatteringDielectric );
		computeMultiscatteringIridescence( material.dfg, material.diffuseColor, material.specularF90, material.iridescence, material.iridescenceF0Metallic, singleScatteringMetallic, multiScatteringMetallic );
	#else
		computeMultiscattering( material.dfg, material.specularColor, material.specularF90, singleScatteringDielectric, multiScatteringDielectric );
		computeMultiscattering( material.dfg, material.diffuseColor, material.specularF90, singleScatteringMetallic, multiScatteringMetallic );
	#endif
	vec3 singleScattering = mix( singleScatteringDielectric, singleScatteringMetallic, material.metalness );
	vec3 multiScattering = mix( multiScatteringDielectric, multiScatteringMetallic, material.metalness );
	vec3 totalScatteringDielectric = singleScatteringDielectric + multiScatteringDielectric;
	#ifdef USE_DIFFUSE_ROUGHNESS
		float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
		vec3 diffuse = EON_DirectionalAlbedo( material.diffuseColor, material.diffuseRoughness, dotNV ) * ( 1.0 - material.metalness ) * ( 1.0 - totalScatteringDielectric );
	#else
		vec3 diffuse = material.diffuseContribution * ( 1.0 - totalScatteringDielectric );
	#endif
	vec3 cosineWeightedIrradiance = irradiance * RECIPROCAL_PI;
	vec3 indirectSpecular = radiance * singleScattering;
	indirectSpecular += multiScattering * cosineWeightedIrradiance;
	vec3 indirectDiffuse = diffuse * cosineWeightedIrradiance;
	#ifdef USE_SHEEN
		float sheenAlbedo = IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
		float sheenEnergyComp = 1.0 - max3( material.sheenColor ) * sheenAlbedo;
		indirectSpecular *= sheenEnergyComp;
		indirectDiffuse *= sheenEnergyComp;
	#endif
	reflectedLight.indirectSpecular += indirectSpecular;
	reflectedLight.indirectDiffuse += indirectDiffuse;
}
#define RE_Direct				RE_Direct_Physical
#define RE_Direct_RectArea		RE_Direct_RectArea_Physical
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Physical
#define RE_IndirectSpecular		RE_IndirectSpecular_Physical
float computeSpecularOcclusion( const in float dotNV, const in float ambientOcclusion, const in float roughness ) {
	return saturate( pow( dotNV + ambientOcclusion, exp2( - 16.0 * roughness - 1.0 ) ) - 1.0 + ambientOcclusion );
}`,Jl=`
vec3 geometryPosition = - vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = ( isOrthographic ) ? vec3( 0, 0, 1 ) : normalize( vViewPosition );
vec3 geometryClearcoatNormal = vec3( 0.0 );
#ifdef USE_CLEARCOAT
	geometryClearcoatNormal = clearcoatNormal;
#endif
#ifdef USE_IRIDESCENCE
	float dotNVi = saturate( dot( normal, geometryViewDir ) );
	if ( material.iridescenceThickness == 0.0 ) {
		material.iridescence = 0.0;
	} else {
		material.iridescence = saturate( material.iridescence );
	}
	if ( material.iridescence > 0.0 ) {
		vec3 iridescenceFresnelDielectric = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.specularColor );
		vec3 iridescenceFresnelMetallic = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.diffuseColor );
		material.iridescenceFresnel = mix( iridescenceFresnelDielectric, iridescenceFresnelMetallic, material.metalness );
		material.iridescenceF0Dielectric = Schlick_to_F0( iridescenceFresnelDielectric, 1.0, dotNVi );
		material.iridescenceF0Metallic = Schlick_to_F0( iridescenceFresnelMetallic, 1.0, dotNVi );
	}
#endif
#ifdef STANDARD
	float dotNVms = saturate( dot( geometryNormal, geometryViewDir ) );
	material.dfg = texture2D( dfgLUT, vec2( material.roughness, dotNVms ) ).rg;
	#if ( NUM_SUN_LIGHTS > 0 || NUM_DIR_LIGHTS > 0 || NUM_POINT_LIGHTS > 0 || NUM_SPOT_LIGHTS > 0 )
		float EssMs = material.dfg.x + material.dfg.y;
		material.multiScatteringCompensation = 1.0 + material.specularColorBlended * ( 1.0 / EssMs - 1.0 );
	#endif
#endif
IncidentLight directLight;
#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )
	PointLight pointLight;
	#if defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0
	PointLightShadow pointLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
		pointLight = pointLights[ i ];
		getPointLightInfo( pointLight, geometryPosition, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS ) && ( defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_BASIC ) )
		pointLightShadow = pointLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )
	SpotLight spotLight;
	vec4 spotColor;
	vec3 spotLightCoord;
	bool inSpotLightMap;
	#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
		spotLight = spotLights[ i ];
		getSpotLightInfo( spotLight, geometryPosition, directLight );
		#if ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#define SPOT_LIGHT_MAP_INDEX UNROLLED_LOOP_INDEX
		#elif ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		#define SPOT_LIGHT_MAP_INDEX NUM_SPOT_LIGHT_MAPS
		#else
		#define SPOT_LIGHT_MAP_INDEX ( UNROLLED_LOOP_INDEX - NUM_SPOT_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#endif
		#if ( SPOT_LIGHT_MAP_INDEX < NUM_SPOT_LIGHT_MAPS )
			spotLightCoord = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;
			inSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) );
			spotColor = texture2D( spotLightMap[ SPOT_LIGHT_MAP_INDEX ], spotLightCoord.xy );
			directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;
		#endif
		#undef SPOT_LIGHT_MAP_INDEX
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		spotLightShadow = spotLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )
	SunLight sunLight;
	#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
	SunLightShadow sunLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SUN_LIGHTS; i ++ ) {
		sunLight = sunLights[ i ];
		getSunLightInfo( sunLight, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SUN_LIGHT_SHADOWS )
		sunLightShadow = sunLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getSunShadow( sunShadowMap[ i ], sunLightShadow, UNROLLED_LOOP_INDEX ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	DirectionalLight directionalLight;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		directionalLightShadow = directionalLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )
	RectAreaLight rectAreaLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_RECT_AREA_LIGHTS; i ++ ) {
		rectAreaLight = rectAreaLights[ i ];
		RE_Direct_RectArea( rectAreaLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if defined( RE_IndirectDiffuse )
	vec3 iblIrradiance = vec3( 0.0 );
	vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );
	#if defined( USE_LIGHT_PROBES )
		irradiance += getLightProbeIrradiance( lightProbe, geometryNormal );
	#endif
	#if ( NUM_HEMI_LIGHTS > 0 )
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
			irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );
		}
		#pragma unroll_loop_end
	#endif
	#if NUM_LIGHT_PROBE_GRIDS > 0
		vec3 probeWorldPos = ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
		vec3 probeWorldNormal = transformNormalByInverseViewMatrix( geometryNormal, viewMatrix );
		int probeGrid = - 1;
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_LIGHT_PROBE_GRIDS; i ++ ) {
			if ( isInsideLightProbeGrid( probeWorldPos, probeWorldNormal, probesMin[ i ], probesMax[ i ], probesResolution[ i ] ) ) probeGrid = UNROLLED_LOOP_INDEX;
		}
		#pragma unroll_loop_end
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_LIGHT_PROBE_GRIDS; i ++ ) {
			if ( probeGrid == UNROLLED_LOOP_INDEX ) irradiance += getLightProbeGridIrradiance( probesSH[ i ], probesMin[ i ], probesMax[ i ], probesResolution[ i ], probeWorldPos, probeWorldNormal );
		}
		#pragma unroll_loop_end
	#endif
#endif
#if defined( RE_IndirectSpecular )
	vec3 radiance = vec3( 0.0 );
	vec3 clearcoatRadiance = vec3( 0.0 );
#endif`,jl=`#if defined( RE_IndirectDiffuse )
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;
		irradiance += lightMapIrradiance;
	#endif
	#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
		#if defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG )
			iblIrradiance += getIBLIrradiance( geometryNormal );
		#endif
	#endif
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
	#ifdef USE_ANISOTROPY
		vec3 iblRadiance = getIBLAnisotropyRadiance( geometryViewDir, geometryNormal, material.roughness, material.anisotropyB, material.anisotropy );
	#else
		vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
	#endif
	#ifdef USE_RETROREFLECTION
		#ifdef USE_ANISOTROPY
			vec3 retroIBLRadiance = getIBLAnisotropyRetroRadiance( geometryViewDir, geometryNormal, material.roughness, material.anisotropyB, material.anisotropy );
		#else
			vec3 retroIBLRadiance = getIBLRetroRadiance( geometryViewDir, geometryNormal, material.roughness );
		#endif
		iblRadiance = mix( iblRadiance, retroIBLRadiance, saturate( material.retroreflectivity ) );
	#endif
	radiance += iblRadiance;
	#ifdef USE_CLEARCOAT
		clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );
	#endif
#endif`,$l=`#if defined( RE_IndirectDiffuse )
	#if defined( LAMBERT ) || defined( PHONG )
		irradiance += iblIrradiance;
	#endif
	RE_IndirectDiffuse( irradiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
#if defined( RE_IndirectSpecular )
	RE_IndirectSpecular( radiance, iblIrradiance, clearcoatRadiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif`,Ql=`#if NUM_LIGHT_PROBE_GRIDS > 0
uniform highp sampler3D probesSH[ NUM_LIGHT_PROBE_GRIDS ];
uniform vec3 probesMin[ NUM_LIGHT_PROBE_GRIDS ];
uniform vec3 probesMax[ NUM_LIGHT_PROBE_GRIDS ];
uniform vec3 probesResolution[ NUM_LIGHT_PROBE_GRIDS ];
bool isInsideLightProbeGrid( vec3 worldPos, vec3 worldNormal, vec3 probesMin, vec3 probesMax, vec3 probesResolution ) {
	vec3 spacing = ( probesMax - probesMin ) / probesResolution;
	vec3 samplePos = worldPos + worldNormal * spacing * 0.5;
	vec3 margin = spacing * 0.01;
	return all( greaterThanEqual( samplePos, probesMin - margin ) ) && all( lessThanEqual( samplePos, probesMax + margin ) );
}
vec3 getLightProbeGridIrradiance( highp sampler3D probesSH, vec3 probesMin, vec3 probesMax, vec3 probesResolution, vec3 worldPos, vec3 worldNormal ) {
	vec3 res = probesResolution;
	vec3 gridRange = probesMax - probesMin;
	vec3 probeSpacing = gridRange / res;
	vec3 samplePos = worldPos + worldNormal * probeSpacing * 0.5;
	vec3 uvw = clamp( ( samplePos - probesMin ) / gridRange, 0.5 / res, 1.0 - 0.5 / res );
	float nz          = res.z;
	float paddedSlices = nz + 2.0;
	float atlasDepth  = 7.0 * paddedSlices;
	float uvZBase     = uvw.z * nz + 1.0;
	vec4 s0 = texture( probesSH, vec3( uvw.xy, ( uvZBase                       ) / atlasDepth ) );
	vec4 s1 = texture( probesSH, vec3( uvw.xy, ( uvZBase +       paddedSlices   ) / atlasDepth ) );
	vec4 s2 = texture( probesSH, vec3( uvw.xy, ( uvZBase + 2.0 * paddedSlices   ) / atlasDepth ) );
	vec4 s3 = texture( probesSH, vec3( uvw.xy, ( uvZBase + 3.0 * paddedSlices   ) / atlasDepth ) );
	vec4 s4 = texture( probesSH, vec3( uvw.xy, ( uvZBase + 4.0 * paddedSlices   ) / atlasDepth ) );
	vec4 s5 = texture( probesSH, vec3( uvw.xy, ( uvZBase + 5.0 * paddedSlices   ) / atlasDepth ) );
	vec4 s6 = texture( probesSH, vec3( uvw.xy, ( uvZBase + 6.0 * paddedSlices   ) / atlasDepth ) );
	vec3 c0 = s0.xyz;
	vec3 c1 = vec3( s0.w, s1.xy );
	vec3 c2 = vec3( s1.zw, s2.x );
	vec3 c3 = s2.yzw;
	vec3 c4 = s3.xyz;
	vec3 c5 = vec3( s3.w, s4.xy );
	vec3 c6 = vec3( s4.zw, s5.x );
	vec3 c7 = s5.yzw;
	vec3 c8 = s6.xyz;
	float x = worldNormal.x, y = worldNormal.y, z = worldNormal.z;
	vec3 result = c0 * 0.886227;
	result += c1 * 2.0 * 0.511664 * y;
	result += c2 * 2.0 * 0.511664 * z;
	result += c3 * 2.0 * 0.511664 * x;
	result += c4 * 2.0 * 0.429043 * x * y;
	result += c5 * 2.0 * 0.429043 * y * z;
	result += c6 * ( 0.743125 * z * z - 0.247708 );
	result += c7 * 2.0 * 0.429043 * x * z;
	result += c8 * 0.429043 * ( x * x - y * y );
	return max( result, vec3( 0.0 ) );
}
#endif`,tc=`#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
	gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( vFragDepth ) * logDepthBufFC * 0.5;
#endif`,ec=`#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
	uniform float logDepthBufFC;
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`,nc=`#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`,ic=`#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
	vFragDepth = 1.0 + gl_Position.w;
	vIsPerspective = float( isPerspectiveMatrix( projectionMatrix ) );
#endif`,rc=`#ifdef USE_MAP
	vec4 sampledDiffuseColor = texture2D( map, vMapUv );
	#ifdef DECODE_VIDEO_TEXTURE
		sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
	#endif
	diffuseColor *= sampledDiffuseColor;
#endif`,sc=`#ifdef USE_MAP
	uniform sampler2D map;
#endif`,oc=`#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
	#if defined( USE_POINTS_UV )
		vec2 uv = vUv;
	#else
		vec2 uv = ( uvTransform * vec3( gl_PointCoord.x, 1.0 - gl_PointCoord.y, 1 ) ).xy;
	#endif
#endif
#ifdef USE_MAP
	diffuseColor *= texture2D( map, uv );
#endif
#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, uv ).g;
#endif`,ac=`#if defined( USE_POINTS_UV )
	varying vec2 vUv;
#else
	#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
		uniform mat3 uvTransform;
	#endif
#endif
#ifdef USE_MAP
	uniform sampler2D map;
#endif
#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`,lc=`float metalnessFactor = metalness;
#ifdef USE_METALNESSMAP
	vec4 texelMetalness = texture2D( metalnessMap, vMetalnessMapUv );
	metalnessFactor *= texelMetalness.b;
#endif`,cc=`#ifdef USE_METALNESSMAP
	uniform sampler2D metalnessMap;
#endif`,uc=`#ifdef USE_INSTANCING_MORPH
	float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	float morphTargetBaseInfluence = texelFetch( morphTexture, ivec2( 0, gl_InstanceID ), 0 ).r;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		morphTargetInfluences[i] =  texelFetch( morphTexture, ivec2( i + 1, gl_InstanceID ), 0 ).r;
	}
#endif`,hc=`#if defined( USE_MORPHCOLORS )
	#if defined( USE_COLOR_ALPHA )
		vColor *= morphTargetBaseInfluence;
	#elif defined( USE_COLOR )
		vColor.rgb *= morphTargetBaseInfluence;
	#endif
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		#if defined( USE_COLOR_ALPHA )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ) * morphTargetInfluences[ i ];
		#elif defined( USE_COLOR )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor.rgb += getMorph( gl_VertexID, i, 2 ).rgb * morphTargetInfluences[ i ];
		#endif
	}
#endif`,fc=`#ifdef USE_MORPHNORMALS
	objectNormal *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) objectNormal += getMorph( gl_VertexID, i, 1 ).xyz * morphTargetInfluences[ i ];
	}
#endif`,dc=`#ifdef USE_MORPHTARGETS
	#ifndef USE_INSTANCING_MORPH
		uniform float morphTargetBaseInfluence;
		uniform float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	#endif
	uniform sampler2DArray morphTargetsTexture;
	uniform ivec2 morphTargetsTextureSize;
	vec4 getMorph( const in int vertexIndex, const in int morphTargetIndex, const in int offset ) {
		int texelIndex = vertexIndex * MORPHTARGETS_TEXTURE_STRIDE + offset;
		int y = texelIndex / morphTargetsTextureSize.x;
		int x = texelIndex - y * morphTargetsTextureSize.x;
		ivec3 morphUV = ivec3( x, y, morphTargetIndex );
		return texelFetch( morphTargetsTexture, morphUV, 0 );
	}
#endif`,pc=`#ifdef USE_MORPHTARGETS
	transformed *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) transformed += getMorph( gl_VertexID, i, 0 ).xyz * morphTargetInfluences[ i ];
	}
#endif`,mc=`float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
#ifdef FLAT_SHADED
	vec3 fdx = dFdx( vViewPosition );
	vec3 fdy = dFdy( vViewPosition );
	vec3 normal = normalize( cross( fdx, fdy ) );
#else
	vec3 normal = normalize( vNormal );
	#ifdef DOUBLE_SIDED
		normal *= faceDirection;
	#endif
#endif
#if defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY )
	#ifdef USE_TANGENT
		mat3 tbn = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn = getTangentFrame( - vViewPosition, normal,
		#if defined( USE_NORMALMAP )
			vNormalMapUv
		#elif defined( USE_CLEARCOAT_NORMALMAP )
			vClearcoatNormalMapUv
		#else
			vUv
		#endif
		);
	#endif
	#ifdef DOUBLE_SIDED
		tbn[0] *= faceDirection;
		tbn[1] *= faceDirection;
	#endif
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	#ifdef USE_TANGENT
		mat3 tbn2 = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn2 = getTangentFrame( - vViewPosition, normal, vClearcoatNormalMapUv );
	#endif
	#ifdef DOUBLE_SIDED
		tbn2[0] *= faceDirection;
		tbn2[1] *= faceDirection;
	#endif
#endif
vec3 nonPerturbedNormal = normal;`,gc=`#ifdef USE_NORMALMAP_OBJECTSPACE
	normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	#ifdef FLIP_SIDED
		normal = - normal;
	#endif
	#ifdef DOUBLE_SIDED
		normal = normal * faceDirection;
	#endif
	normal = normalize( normalMatrix * normal );
#elif defined( USE_NORMALMAP_TANGENTSPACE )
	vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	#if defined( USE_PACKED_NORMALMAP )
		mapN = vec3( mapN.xy, sqrt( saturate( 1.0 - dot( mapN.xy, mapN.xy ) ) ) );
	#endif
	mapN.xy *= normalScale;
	normal = normalize( tbn * mapN );
#elif defined( USE_BUMPMAP )
	normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
#endif`,xc=`#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`,_c=`#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`,Mc=`#ifndef FLAT_SHADED
	vNormal = normalize( transformedNormal );
	#ifdef USE_TANGENT
		vTangent = normalize( transformedTangent );
		vBitangent = normalize( cross( vNormal, vTangent ) * tangent.w );
		#ifdef FLIP_SIDED
			vBitangent = - vBitangent;
		#endif
	#endif
#endif`,yc=`#ifdef USE_NORMALMAP
	uniform sampler2D normalMap;
	uniform vec2 normalScale;
#endif
#ifdef USE_NORMALMAP_OBJECTSPACE
	uniform mat3 normalMatrix;
#endif
#if ! defined ( USE_TANGENT ) && ( defined ( USE_NORMALMAP_TANGENTSPACE ) || defined ( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY ) )
	mat3 getTangentFrame( vec3 eye_pos, vec3 surf_norm, vec2 uv ) {
		vec3 q0 = dFdx( eye_pos.xyz );
		vec3 q1 = dFdy( eye_pos.xyz );
		vec2 st0 = dFdx( uv.st );
		vec2 st1 = dFdy( uv.st );
		vec3 N = surf_norm;
		vec3 q1perp = cross( q1, N );
		vec3 q0perp = cross( N, q0 );
		vec3 T = q1perp * st0.x + q0perp * st1.x;
		vec3 B = q1perp * st0.y + q0perp * st1.y;
		float det = max( dot( T, T ), dot( B, B ) );
		float scale = ( det == 0.0 ) ? 0.0 : inversesqrt( det );
		return mat3( T * scale, B * scale, N );
	}
#endif`,bc=`#ifdef USE_CLEARCOAT
	vec3 clearcoatNormal = nonPerturbedNormal;
#endif`,vc=`#ifdef USE_CLEARCOAT_NORMALMAP
	vec3 clearcoatMapN = texture2D( clearcoatNormalMap, vClearcoatNormalMapUv ).xyz * 2.0 - 1.0;
	clearcoatMapN.xy *= clearcoatNormalScale;
	clearcoatNormal = normalize( tbn2 * clearcoatMapN );
#endif`,Sc=`#ifdef USE_CLEARCOATMAP
	uniform sampler2D clearcoatMap;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform sampler2D clearcoatNormalMap;
	uniform vec2 clearcoatNormalScale;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform sampler2D clearcoatRoughnessMap;
#endif`,wc=`#ifdef USE_IRIDESCENCEMAP
	uniform sampler2D iridescenceMap;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform sampler2D iridescenceThicknessMap;
#endif`,Ec=`#ifdef OPAQUE
diffuseColor.a = 1.0;
#endif
#ifdef USE_TRANSMISSION
diffuseColor.a *= material.transmissionAlpha;
#endif
gl_FragColor = vec4( outgoingLight, diffuseColor.a );`,Tc=`vec3 packNormalToRGB( const in vec3 normal ) {
	return normalize( normal ) * 0.5 + 0.5;
}
vec3 unpackRGBToNormal( const in vec3 rgb ) {
	return 2.0 * rgb.xyz - 1.0;
}
const float PackUpscale = 256. / 255.;const float UnpackDownscale = 255. / 256.;const float ShiftRight8 = 1. / 256.;
const float Inv255 = 1. / 255.;
const vec4 PackFactors = vec4( 1.0, 256.0, 256.0 * 256.0, 256.0 * 256.0 * 256.0 );
const vec2 UnpackFactors2 = vec2( UnpackDownscale, 1.0 / PackFactors.g );
const vec3 UnpackFactors3 = vec3( UnpackDownscale / PackFactors.rg, 1.0 / PackFactors.b );
const vec4 UnpackFactors4 = vec4( UnpackDownscale / PackFactors.rgb, 1.0 / PackFactors.a );
vec4 packDepthToRGBA( const in float v ) {
	if( v <= 0.0 )
		return vec4( 0., 0., 0., 0. );
	if( v >= 1.0 )
		return vec4( 1., 1., 1., 1. );
	float vuf;
	float af = modf( v * PackFactors.a, vuf );
	float bf = modf( vuf * ShiftRight8, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec4( vuf * Inv255, gf * PackUpscale, bf * PackUpscale, af );
}
vec3 packDepthToRGB( const in float v ) {
	if( v <= 0.0 )
		return vec3( 0., 0., 0. );
	if( v >= 1.0 )
		return vec3( 1., 1., 1. );
	float vuf;
	float bf = modf( v * PackFactors.b, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec3( vuf * Inv255, gf * PackUpscale, bf );
}
vec2 packDepthToRG( const in float v ) {
	if( v <= 0.0 )
		return vec2( 0., 0. );
	if( v >= 1.0 )
		return vec2( 1., 1. );
	float vuf;
	float gf = modf( v * 256., vuf );
	return vec2( vuf * Inv255, gf );
}
float unpackRGBAToDepth( const in vec4 v ) {
	return dot( v, UnpackFactors4 );
}
float unpackRGBToDepth( const in vec3 v ) {
	return dot( v, UnpackFactors3 );
}
float unpackRGToDepth( const in vec2 v ) {
	return v.r * UnpackFactors2.r + v.g * UnpackFactors2.g;
}
vec4 pack2HalfToRGBA( const in vec2 v ) {
	vec4 r = vec4( v.x, fract( v.x * 255.0 ), v.y, fract( v.y * 255.0 ) );
	return vec4( r.x - r.y / 255.0, r.y, r.z - r.w / 255.0, r.w );
}
vec2 unpackRGBATo2Half( const in vec4 v ) {
	return vec2( v.x + ( v.y / 255.0 ), v.z + ( v.w / 255.0 ) );
}
float viewZToOrthographicDepth( const in float viewZ, const in float near, const in float far ) {
	return ( viewZ + near ) / ( near - far );
}
float orthographicDepthToViewZ( const in float depth, const in float near, const in float far ) {
	#ifdef USE_REVERSED_DEPTH_BUFFER
	
		return depth * ( far - near ) - far;
	#else
		return depth * ( near - far ) - near;
	#endif
}
float viewZToPerspectiveDepth( const in float viewZ, const in float near, const in float far ) {
	return ( ( near + viewZ ) * far ) / ( ( far - near ) * viewZ );
}
float perspectiveDepthToViewZ( const in float depth, const in float near, const in float far ) {
	
	#ifdef USE_REVERSED_DEPTH_BUFFER
		return ( near * far ) / ( ( near - far ) * depth - near );
	#else
		return ( near * far ) / ( ( far - near ) * depth - far );
	#endif
}`,Ac=`#ifdef PREMULTIPLIED_ALPHA
	gl_FragColor.rgb *= gl_FragColor.a;
#endif`,Rc=`vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`,Cc=`#ifdef DITHERING
	gl_FragColor.rgb = dithering( gl_FragColor.rgb );
#endif`,Ic=`#ifdef DITHERING
	vec3 dithering( vec3 color ) {
		float grid_position = rand( gl_FragCoord.xy );
		vec3 dither_shift_RGB = vec3( 0.25 / 255.0, -0.25 / 255.0, 0.25 / 255.0 );
		dither_shift_RGB = mix( 2.0 * dither_shift_RGB, -2.0 * dither_shift_RGB, grid_position );
		return color + dither_shift_RGB;
	}
#endif`,Pc=`float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
	vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
	roughnessFactor *= texelRoughness.g;
#endif`,Lc=`#ifdef USE_ROUGHNESSMAP
	uniform sampler2D roughnessMap;
#endif`,Nc=`#if NUM_SPOT_LIGHT_COORDS > 0
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#if NUM_SPOT_LIGHT_MAPS > 0
	uniform sampler2D spotLightMap[ NUM_SPOT_LIGHT_MAPS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_SUN_LIGHT_SHADOWS > 0
		#define SUN_LIGHT_CASCADES 2
		#if defined( SHADOWMAP_TYPE_PCF )
			uniform sampler2DShadow sunShadowMap[ NUM_SUN_LIGHT_SHADOWS ];
		#else
			uniform sampler2D sunShadowMap[ NUM_SUN_LIGHT_SHADOWS ];
		#endif
		uniform mat4 sunShadowMatrix[ NUM_SUN_LIGHT_SHADOWS * SUN_LIGHT_CASCADES ];
		uniform vec4 sunShadowCascade[ NUM_SUN_LIGHT_SHADOWS * SUN_LIGHT_CASCADES ];
		varying vec4 vSunShadowWorldPosition;
		varying vec3 vSunShadowWorldNormal;
		struct SunLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SunLightShadow sunLightShadows[ NUM_SUN_LIGHT_SHADOWS ];
	#endif
	#if NUM_DIR_LIGHT_SHADOWS > 0
		#if defined( SHADOWMAP_TYPE_PCF )
			uniform sampler2DShadow directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
		#else
			uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
		#endif
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		#if defined( SHADOWMAP_TYPE_PCF )
			uniform sampler2DShadow spotShadowMap[ NUM_SPOT_LIGHT_SHADOWS ];
		#else
			uniform sampler2D spotShadowMap[ NUM_SPOT_LIGHT_SHADOWS ];
		#endif
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		#if defined( SHADOWMAP_TYPE_PCF )
			uniform samplerCubeShadow pointShadowMap[ NUM_POINT_LIGHT_SHADOWS ];
		#elif defined( SHADOWMAP_TYPE_BASIC )
			uniform samplerCube pointShadowMap[ NUM_POINT_LIGHT_SHADOWS ];
		#endif
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
	#if defined( SHADOWMAP_TYPE_PCF )
		float interleavedGradientNoise( vec2 position ) {
			return fract( 52.9829189 * fract( dot( position, vec2( 0.06711056, 0.00583715 ) ) ) );
		}
		vec2 vogelDiskSample( int sampleIndex, int samplesCount, float phi ) {
			const float goldenAngle = 2.399963229728653;
			float r = sqrt( ( float( sampleIndex ) + 0.5 ) / float( samplesCount ) );
			float theta = float( sampleIndex ) * goldenAngle + phi;
			return vec2( cos( theta ), sin( theta ) ) * r;
		}
	#endif
	#if defined( SHADOWMAP_TYPE_PCF )
		float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
			float shadow = 1.0;
			shadowCoord.xyz /= shadowCoord.w;
			#ifdef USE_REVERSED_DEPTH_BUFFER
				shadowCoord.z -= shadowBias;
			#else
				shadowCoord.z += shadowBias;
			#endif
			bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
			bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
			if ( frustumTest ) {
				vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
				vec2 radius = shadowRadius * texelSize;
				float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
				shadow = (
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 1, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 2, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 3, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 4, 5, phi ) * radius, shadowCoord.z ) )
				) * 0.2;
			}
			return mix( 1.0, shadow, shadowIntensity );
		}
	#elif defined( SHADOWMAP_TYPE_VSM )
		float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
			float shadow = 1.0;
			shadowCoord.xyz /= shadowCoord.w;
			#ifdef USE_REVERSED_DEPTH_BUFFER
				shadowCoord.z -= shadowBias;
			#else
				shadowCoord.z += shadowBias;
			#endif
			bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
			bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
			if ( frustumTest ) {
				vec2 distribution = texture2D( shadowMap, shadowCoord.xy ).rg;
				float mean = distribution.x;
				float variance = distribution.y * distribution.y;
				#ifdef USE_REVERSED_DEPTH_BUFFER
					float hard_shadow = step( mean, shadowCoord.z );
				#else
					float hard_shadow = step( shadowCoord.z, mean );
				#endif
				
				if ( hard_shadow == 1.0 ) {
					shadow = 1.0;
				} else {
					variance = max( variance, 0.0000001 );
					float d = shadowCoord.z - mean;
					float p_max = variance / ( variance + d * d );
					p_max = clamp( ( p_max - 0.3 ) / 0.65, 0.0, 1.0 );
					shadow = max( hard_shadow, p_max );
				}
			}
			return mix( 1.0, shadow, shadowIntensity );
		}
	#else
		float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
			float shadow = 1.0;
			shadowCoord.xyz /= shadowCoord.w;
			#ifdef USE_REVERSED_DEPTH_BUFFER
				shadowCoord.z -= shadowBias;
			#else
				shadowCoord.z += shadowBias;
			#endif
			bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
			bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
			if ( frustumTest ) {
				float depth = texture2D( shadowMap, shadowCoord.xy ).r;
				#ifdef USE_REVERSED_DEPTH_BUFFER
					shadow = step( depth, shadowCoord.z );
				#else
					shadow = step( shadowCoord.z, depth );
				#endif
			}
			return mix( 1.0, shadow, shadowIntensity );
		}
	#endif
	#if NUM_SUN_LIGHT_SHADOWS > 0
		float getSunShadow(
			#if defined( SHADOWMAP_TYPE_PCF )
				sampler2DShadow shadowMap,
			#else
				sampler2D shadowMap,
			#endif
			SunLightShadow sunLightShadow,
			int shadowIndex
		) {
			vec4 shadowWorldPosition = vec4( vSunShadowWorldPosition.xyz + vSunShadowWorldNormal * sunLightShadow.shadowNormalBias, 1.0 );
			float viewDepth = vSunShadowWorldPosition.w;
			int cascadeOffset = shadowIndex * SUN_LIGHT_CASCADES;
			float shadow = 1.0;
			for ( int i = SUN_LIGHT_CASCADES - 1; i >= 0; i -- ) {
				vec4 cascade = sunShadowCascade[ cascadeOffset + i ];
				if ( viewDepth >= cascade.x && viewDepth < cascade.y ) {
					float cascadeShadow = getShadow(
						shadowMap,
						sunLightShadow.shadowMapSize,
						sunLightShadow.shadowIntensity,
						sunLightShadow.shadowBias,
						sunLightShadow.shadowRadius,
						sunShadowMatrix[ cascadeOffset + i ] * shadowWorldPosition
					);
					shadow = mix( cascadeShadow, shadow, smoothstep( cascade.z, cascade.y, viewDepth ) );
				}
			}
			return shadow;
		}
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
	#if defined( SHADOWMAP_TYPE_PCF )
	float getPointShadow( samplerCubeShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord, float shadowCameraNear, float shadowCameraFar ) {
		float shadow = 1.0;
		vec3 lightToPosition = shadowCoord.xyz;
		vec3 bd3D = normalize( lightToPosition );
		vec3 absVec = abs( lightToPosition );
		float viewSpaceZ = max( max( absVec.x, absVec.y ), absVec.z );
		if ( viewSpaceZ - shadowCameraFar <= 0.0 && viewSpaceZ - shadowCameraNear >= 0.0 ) {
			float lightDistance = length( lightToPosition );
			float depthRange = shadowCameraFar - shadowCameraNear;
			#ifdef USE_REVERSED_DEPTH_BUFFER
				float depthA = - shadowCameraNear / depthRange - shadowBias;
				float depthB = shadowCameraNear * shadowCameraFar / ( depthRange * lightDistance );
			#else
				float depthA = shadowCameraFar / depthRange + shadowBias;
				float depthB = - shadowCameraNear * shadowCameraFar / ( depthRange * lightDistance );
			#endif
			float texelSize = shadowRadius / shadowMapSize.x;
			vec3 absDir = abs( bd3D );
			vec3 tangent = absDir.x > absDir.z ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 );
			tangent = normalize( cross( bd3D, tangent ) );
			vec3 bitangent = cross( bd3D, tangent );
			float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
			shadow = 0.0;
			for ( int i = 0; i < 5; i ++ ) {
				vec2 offset = vogelDiskSample( i, 5, phi );
				vec3 direction = bd3D + ( tangent * offset.x + bitangent * offset.y ) * texelSize;
				vec3 absDirection = abs( direction );
				float dp = depthA + depthB / max( max( absDirection.x, absDirection.y ), absDirection.z );
				shadow += texture( shadowMap, vec4( direction, dp ) );
			}
			shadow *= 0.2;
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
	#elif defined( SHADOWMAP_TYPE_BASIC )
	float getPointShadow( samplerCube shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord, float shadowCameraNear, float shadowCameraFar ) {
		float shadow = 1.0;
		vec3 lightToPosition = shadowCoord.xyz;
		vec3 absVec = abs( lightToPosition );
		float viewSpaceZ = max( max( absVec.x, absVec.y ), absVec.z );
		if ( viewSpaceZ - shadowCameraFar <= 0.0 && viewSpaceZ - shadowCameraNear >= 0.0 ) {
			float dp = ( shadowCameraFar * ( viewSpaceZ - shadowCameraNear ) ) / ( viewSpaceZ * ( shadowCameraFar - shadowCameraNear ) );
			dp += shadowBias;
			vec3 bd3D = normalize( lightToPosition );
			float depth = textureCube( shadowMap, bd3D ).r;
			#ifdef USE_REVERSED_DEPTH_BUFFER
				depth = 1.0 - depth;
			#endif
			shadow = step( dp, depth );
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
	#endif
	#endif
#endif`,Dc=`#if NUM_SPOT_LIGHT_COORDS > 0
	uniform mat4 spotLightMatrix[ NUM_SPOT_LIGHT_COORDS ];
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_SUN_LIGHT_SHADOWS > 0
		varying vec4 vSunShadowWorldPosition;
		varying vec3 vSunShadowWorldNormal;
	#endif
	#if NUM_DIR_LIGHT_SHADOWS > 0
		uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		uniform mat4 pointShadowMatrix[ NUM_POINT_LIGHT_SHADOWS ];
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
#endif`,Fc=`#if ( defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 || NUM_SUN_LIGHT_SHADOWS > 0 || NUM_POINT_LIGHT_SHADOWS > 0 ) ) || ( NUM_SPOT_LIGHT_COORDS > 0 )
	#ifdef HAS_NORMAL
		vec3 shadowWorldNormal = transformNormalByInverseViewMatrix( transformedNormal, viewMatrix );
	#else
		vec3 shadowWorldNormal = vec3( 0.0 );
	#endif
	vec4 shadowWorldPosition;
#endif
#if defined( USE_SHADOWMAP )
	#if NUM_SUN_LIGHT_SHADOWS > 0
		vSunShadowWorldPosition = vec4( worldPosition.xyz, - mvPosition.z );
		vSunShadowWorldNormal = shadowWorldNormal;
	#endif
	#if NUM_DIR_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );
			vDirectionalShadowCoord[ i ] = directionalShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * pointLightShadows[ i ].shadowNormalBias, 0 );
			vPointShadowCoord[ i ] = pointShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
#endif
#if NUM_SPOT_LIGHT_COORDS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_COORDS; i ++ ) {
		shadowWorldPosition = worldPosition;
		#if ( defined( USE_SHADOWMAP ) && UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
			shadowWorldPosition.xyz += shadowWorldNormal * spotLightShadows[ i ].shadowNormalBias;
		#endif
		vSpotLightCoord[ i ] = spotLightMatrix[ i ] * shadowWorldPosition;
	}
	#pragma unroll_loop_end
#endif`,zc=`float getShadowMask() {
	float shadow = 1.0;
	#ifdef USE_SHADOWMAP
	#if NUM_SUN_LIGHT_SHADOWS > 0
	SunLightShadow sunLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SUN_LIGHT_SHADOWS; i ++ ) {
		sunLight = sunLightShadows[ i ];
		shadow *= receiveShadow ? getSunShadow( sunShadowMap[ i ], sunLight, UNROLLED_LOOP_INDEX ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
		directionalLight = directionalLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( directionalShadowMap[ i ], directionalLight.shadowMapSize, directionalLight.shadowIntensity, directionalLight.shadowBias, directionalLight.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {
		spotLight = spotLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( spotShadowMap[ i ], spotLight.shadowMapSize, spotLight.shadowIntensity, spotLight.shadowBias, spotLight.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0 && ( defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_BASIC ) )
	PointLightShadow pointLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
		pointLight = pointLightShadows[ i ];
		shadow *= receiveShadow ? getPointShadow( pointShadowMap[ i ], pointLight.shadowMapSize, pointLight.shadowIntensity, pointLight.shadowBias, pointLight.shadowRadius, vPointShadowCoord[ i ], pointLight.shadowCameraNear, pointLight.shadowCameraFar ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#endif
	return shadow;
}`,Oc=`#ifdef USE_SKINNING
	mat4 boneMatX = getBoneMatrix( skinIndex.x );
	mat4 boneMatY = getBoneMatrix( skinIndex.y );
	mat4 boneMatZ = getBoneMatrix( skinIndex.z );
	mat4 boneMatW = getBoneMatrix( skinIndex.w );
#endif`,Uc=`#ifdef USE_SKINNING
	uniform mat4 bindMatrix;
	uniform mat4 bindMatrixInverse;
	uniform highp sampler2D boneTexture;
	mat4 getBoneMatrix( const in float i ) {
		int size = textureSize( boneTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( boneTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( boneTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( boneTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( boneTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
#endif`,kc=`#ifdef USE_SKINNING
	vec4 skinVertex = bindMatrix * vec4( transformed, 1.0 );
	vec4 skinned = vec4( 0.0 );
	skinned += boneMatX * skinVertex * skinWeight.x;
	skinned += boneMatY * skinVertex * skinWeight.y;
	skinned += boneMatZ * skinVertex * skinWeight.z;
	skinned += boneMatW * skinVertex * skinWeight.w;
	transformed = ( bindMatrixInverse * skinned ).xyz;
#endif`,Bc=`#ifdef USE_SKINNING
	mat4 skinMatrix = mat4( 0.0 );
	skinMatrix += skinWeight.x * boneMatX;
	skinMatrix += skinWeight.y * boneMatY;
	skinMatrix += skinWeight.z * boneMatZ;
	skinMatrix += skinWeight.w * boneMatW;
	skinMatrix = bindMatrixInverse * skinMatrix * bindMatrix;
	objectNormal = vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;
	#ifdef USE_TANGENT
		objectTangent = vec4( skinMatrix * vec4( objectTangent, 0.0 ) ).xyz;
	#endif
#endif`,Hc=`float specularStrength;
#ifdef USE_SPECULARMAP
	vec4 texelSpecular = texture2D( specularMap, vSpecularMapUv );
	specularStrength = texelSpecular.r;
#else
	specularStrength = 1.0;
#endif`,Gc=`#ifdef USE_SPECULARMAP
	uniform sampler2D specularMap;
#endif`,Vc=`#if defined( TONE_MAPPING )
	gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
#endif`,Wc=`#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
uniform float toneMappingExposure;
vec3 LinearToneMapping( vec3 color ) {
	return saturate( toneMappingExposure * color );
}
vec3 ReinhardToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	return saturate( color / ( vec3( 1.0 ) + color ) );
}
vec3 CineonToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	color = max( vec3( 0.0 ), color - 0.004 );
	return pow( ( color * ( 6.2 * color + 0.5 ) ) / ( color * ( 6.2 * color + 1.7 ) + 0.06 ), vec3( 2.2 ) );
}
vec3 RRTAndODTFit( vec3 v ) {
	vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
	vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
	return a / b;
}
vec3 ACESFilmicToneMapping( vec3 color ) {
	const mat3 ACESInputMat = mat3(
		vec3( 0.59719, 0.07600, 0.02840 ),		vec3( 0.35458, 0.90834, 0.13383 ),
		vec3( 0.04823, 0.01566, 0.83777 )
	);
	const mat3 ACESOutputMat = mat3(
		vec3(  1.60475, -0.10208, -0.00327 ),		vec3( -0.53108,  1.10813, -0.07276 ),
		vec3( -0.07367, -0.00605,  1.07602 )
	);
	color *= toneMappingExposure / 0.6;
	color = ACESInputMat * color;
	color = RRTAndODTFit( color );
	color = ACESOutputMat * color;
	return saturate( color );
}
const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(
	vec3( 1.6605, - 0.1246, - 0.0182 ),
	vec3( - 0.5876, 1.1329, - 0.1006 ),
	vec3( - 0.0728, - 0.0083, 1.1187 )
);
const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(
	vec3( 0.6274, 0.0691, 0.0164 ),
	vec3( 0.3293, 0.9195, 0.0880 ),
	vec3( 0.0433, 0.0113, 0.8956 )
);
vec3 agxDefaultContrastApprox( vec3 x ) {
	vec3 x2 = x * x;
	vec3 x4 = x2 * x2;
	return + 15.5 * x4 * x2
		- 40.14 * x4 * x
		+ 31.96 * x4
		- 6.868 * x2 * x
		+ 0.4298 * x2
		+ 0.1191 * x
		- 0.00232;
}
vec3 AgXToneMapping( vec3 color ) {
	const mat3 AgXInsetMatrix = mat3(
		vec3( 0.856627153315983, 0.137318972929847, 0.11189821299995 ),
		vec3( 0.0951212405381588, 0.761241990602591, 0.0767994186031903 ),
		vec3( 0.0482516061458583, 0.101439036467562, 0.811302368396859 )
	);
	const mat3 AgXOutsetMatrix = mat3(
		vec3( 1.1271005818144368, - 0.1413297634984383, - 0.14132976349843826 ),
		vec3( - 0.11060664309660323, 1.157823702216272, - 0.11060664309660294 ),
		vec3( - 0.016493938717834573, - 0.016493938717834257, 1.2519364065950405 )
	);
	const float AgxMinEv = - 12.47393;	const float AgxMaxEv = 4.026069;
	color *= toneMappingExposure;
	color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
	color = AgXInsetMatrix * color;
	color = max( color, 1e-10 );	color = log2( color );
	color = ( color - AgxMinEv ) / ( AgxMaxEv - AgxMinEv );
	color = clamp( color, 0.0, 1.0 );
	color = agxDefaultContrastApprox( color );
	color = AgXOutsetMatrix * color;
	color = pow( max( vec3( 0.0 ), color ), vec3( 2.2 ) );
	color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
	color = clamp( color, 0.0, 1.0 );
	return color;
}
vec3 NeutralToneMapping( vec3 color ) {
	const float StartCompression = 0.8 - 0.04;
	const float Desaturation = 0.15;
	color *= toneMappingExposure;
	float x = min( color.r, min( color.g, color.b ) );
	float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
	color -= offset;
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak < StartCompression ) return color;
	float d = 1. - StartCompression;
	float newPeak = 1. - d * d / ( peak + d - StartCompression );
	color *= newPeak / peak;
	float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );
	return mix( color, vec3( newPeak ), g );
}
vec3 CustomToneMapping( vec3 color ) { return color; }`,qc=`#ifdef USE_TRANSMISSION
	material.transmission = transmission;
	material.transmissionAlpha = 1.0;
	material.thickness = thickness;
	material.attenuationDistance = attenuationDistance;
	material.attenuationColor = attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		material.transmission *= texture2D( transmissionMap, vTransmissionMapUv ).r;
	#endif
	#ifdef USE_THICKNESSMAP
		material.thickness *= texture2D( thicknessMap, vThicknessMapUv ).g;
	#endif
	vec3 pos = vWorldPosition;
	vec3 v = normalize( cameraPosition - pos );
	vec3 n = transformNormalByInverseViewMatrix( normal, viewMatrix );
	vec4 transmitted = getIBLVolumeRefraction(
		n, v, material.roughness, material.diffuseContribution, material.specularColorBlended, material.specularF90,
		pos, modelMatrix, viewMatrix, projectionMatrix, material.dispersion, material.ior, material.thickness,
		material.attenuationColor, material.attenuationDistance );
	material.transmissionAlpha = mix( material.transmissionAlpha, transmitted.a, material.transmission );
	totalDiffuse = mix( totalDiffuse, transmitted.rgb, material.transmission );
#endif`,Xc=`#ifdef USE_TRANSMISSION
	uniform float transmission;
	uniform float thickness;
	uniform float attenuationDistance;
	uniform vec3 attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		uniform sampler2D transmissionMap;
	#endif
	#ifdef USE_THICKNESSMAP
		uniform sampler2D thicknessMap;
	#endif
	uniform vec2 transmissionSamplerSize;
	uniform sampler2D transmissionSamplerMap;
	uniform mat4 modelMatrix;
	uniform mat4 projectionMatrix;
	varying vec3 vWorldPosition;
	float w0( float a ) {
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - a + 3.0 ) - 3.0 ) + 1.0 );
	}
	float w1( float a ) {
		return ( 1.0 / 6.0 ) * ( a *  a * ( 3.0 * a - 6.0 ) + 4.0 );
	}
	float w2( float a ){
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - 3.0 * a + 3.0 ) + 3.0 ) + 1.0 );
	}
	float w3( float a ) {
		return ( 1.0 / 6.0 ) * ( a * a * a );
	}
	float g0( float a ) {
		return w0( a ) + w1( a );
	}
	float g1( float a ) {
		return w2( a ) + w3( a );
	}
	float h0( float a ) {
		return - 1.0 + w1( a ) / ( w0( a ) + w1( a ) );
	}
	float h1( float a ) {
		return 1.0 + w3( a ) / ( w2( a ) + w3( a ) );
	}
	vec4 bicubic( sampler2D tex, vec2 uv, vec4 texelSize, float lod ) {
		uv = uv * texelSize.zw + 0.5;
		vec2 iuv = floor( uv );
		vec2 fuv = fract( uv );
		float g0x = g0( fuv.x );
		float g1x = g1( fuv.x );
		float h0x = h0( fuv.x );
		float h1x = h1( fuv.x );
		float h0y = h0( fuv.y );
		float h1y = h1( fuv.y );
		vec2 p0 = ( vec2( iuv.x + h0x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p1 = ( vec2( iuv.x + h1x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p2 = ( vec2( iuv.x + h0x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		vec2 p3 = ( vec2( iuv.x + h1x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		return g0( fuv.y ) * ( g0x * textureLod( tex, p0, lod ) + g1x * textureLod( tex, p1, lod ) ) +
			g1( fuv.y ) * ( g0x * textureLod( tex, p2, lod ) + g1x * textureLod( tex, p3, lod ) );
	}
	vec4 textureBicubic( sampler2D sampler, vec2 uv, float lod ) {
		vec2 fLodSize = vec2( textureSize( sampler, int( lod ) ) );
		vec2 cLodSize = vec2( textureSize( sampler, int( lod + 1.0 ) ) );
		vec2 fLodSizeInv = 1.0 / fLodSize;
		vec2 cLodSizeInv = 1.0 / cLodSize;
		vec4 fSample = bicubic( sampler, uv, vec4( fLodSizeInv, fLodSize ), floor( lod ) );
		vec4 cSample = bicubic( sampler, uv, vec4( cLodSizeInv, cLodSize ), ceil( lod ) );
		return mix( fSample, cSample, fract( lod ) );
	}
	vec3 getVolumeTransmissionRay( const in vec3 n, const in vec3 v, const in float thickness, const in float ior, const in mat4 modelMatrix ) {
		vec3 refractionVector = refract( - v, normalize( n ), 1.0 / ior );
		vec3 modelScale;
		modelScale.x = length( vec3( modelMatrix[ 0 ].xyz ) );
		modelScale.y = length( vec3( modelMatrix[ 1 ].xyz ) );
		modelScale.z = length( vec3( modelMatrix[ 2 ].xyz ) );
		return normalize( refractionVector ) * thickness * modelScale;
	}
	float applyIorToRoughness( const in float roughness, const in float ior ) {
		return roughness * clamp( ior * 2.0 - 2.0, 0.0, 1.0 );
	}
	vec4 getTransmissionSample( const in vec2 fragCoord, const in float roughness, const in float ior ) {
		float lod = log2( transmissionSamplerSize.x ) * applyIorToRoughness( roughness, ior );
		return textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );
	}
	vec3 volumeAttenuation( const in float transmissionDistance, const in vec3 attenuationColor, const in float attenuationDistance ) {
		if ( isinf( attenuationDistance ) ) {
			return vec3( 1.0 );
		} else {
			vec3 attenuationCoefficient = -log( attenuationColor ) / attenuationDistance;
			vec3 transmittance = exp( - attenuationCoefficient * transmissionDistance );			return transmittance;
		}
	}
	vec4 getIBLVolumeRefraction( const in vec3 n, const in vec3 v, const in float roughness, const in vec3 diffuseColor,
		const in vec3 specularColor, const in float specularF90, const in vec3 position, const in mat4 modelMatrix,
		const in mat4 viewMatrix, const in mat4 projMatrix, const in float dispersion, const in float ior, const in float thickness,
		const in vec3 attenuationColor, const in float attenuationDistance ) {
		vec4 transmittedLight;
		vec3 transmittance;
		#ifdef USE_DISPERSION
			float halfSpread = ( ior - 1.0 ) * 0.025 * dispersion;
			vec3 iors = vec3( ior - halfSpread, ior, ior + halfSpread );
			for ( int i = 0; i < 3; i ++ ) {
				vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, iors[ i ], modelMatrix );
				vec3 refractedRayExit = position + transmissionRay;
				vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
				vec2 refractionCoords = ndcPos.xy / ndcPos.w;
				refractionCoords += 1.0;
				refractionCoords /= 2.0;
				vec4 transmissionSample = getTransmissionSample( refractionCoords, roughness, iors[ i ] );
				transmittedLight[ i ] = transmissionSample[ i ];
				transmittedLight.a += transmissionSample.a;
				transmittance[ i ] = diffuseColor[ i ] * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance )[ i ];
			}
			transmittedLight.a /= 3.0;
		#else
			vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, ior, modelMatrix );
			vec3 refractedRayExit = position + transmissionRay;
			vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
			vec2 refractionCoords = ndcPos.xy / ndcPos.w;
			refractionCoords += 1.0;
			refractionCoords /= 2.0;
			transmittedLight = getTransmissionSample( refractionCoords, roughness, ior );
			transmittance = diffuseColor * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance );
		#endif
		vec3 attenuatedColor = transmittance * transmittedLight.rgb;
		vec3 F = EnvironmentBRDF( n, v, specularColor, specularF90, roughness );
		float transmittanceFactor = ( transmittance.r + transmittance.g + transmittance.b ) / 3.0;
		return vec4( ( 1.0 - F ) * attenuatedColor, 1.0 - ( 1.0 - transmittedLight.a ) * transmittanceFactor );
	}
#endif`,Yc=`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_DIFFUSE_ROUGHNESSMAP
	varying vec2 vDiffuseRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_SPECULARMAP
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`,Kc=`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	uniform mat3 mapTransform;
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	uniform mat3 alphaMapTransform;
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	uniform mat3 lightMapTransform;
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	uniform mat3 aoMapTransform;
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	uniform mat3 bumpMapTransform;
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	uniform mat3 normalMapTransform;
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_DISPLACEMENTMAP
	uniform mat3 displacementMapTransform;
	varying vec2 vDisplacementMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	uniform mat3 emissiveMapTransform;
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	uniform mat3 metalnessMapTransform;
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	uniform mat3 roughnessMapTransform;
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_DIFFUSE_ROUGHNESSMAP
	uniform mat3 diffuseRoughnessMapTransform;
	varying vec2 vDiffuseRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	uniform mat3 anisotropyMapTransform;
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	uniform mat3 clearcoatMapTransform;
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform mat3 clearcoatNormalMapTransform;
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform mat3 clearcoatRoughnessMapTransform;
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	uniform mat3 sheenColorMapTransform;
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	uniform mat3 sheenRoughnessMapTransform;
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	uniform mat3 iridescenceMapTransform;
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform mat3 iridescenceThicknessMapTransform;
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SPECULARMAP
	uniform mat3 specularMapTransform;
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	uniform mat3 specularColorMapTransform;
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	uniform mat3 specularIntensityMapTransform;
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`,Zc=`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	vUv = vec3( uv, 1 ).xy;
#endif
#ifdef USE_MAP
	vMapUv = ( mapTransform * vec3( MAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ALPHAMAP
	vAlphaMapUv = ( alphaMapTransform * vec3( ALPHAMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_LIGHTMAP
	vLightMapUv = ( lightMapTransform * vec3( LIGHTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_AOMAP
	vAoMapUv = ( aoMapTransform * vec3( AOMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_BUMPMAP
	vBumpMapUv = ( bumpMapTransform * vec3( BUMPMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_NORMALMAP
	vNormalMapUv = ( normalMapTransform * vec3( NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_DISPLACEMENTMAP
	vDisplacementMapUv = ( displacementMapTransform * vec3( DISPLACEMENTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_EMISSIVEMAP
	vEmissiveMapUv = ( emissiveMapTransform * vec3( EMISSIVEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_METALNESSMAP
	vMetalnessMapUv = ( metalnessMapTransform * vec3( METALNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ROUGHNESSMAP
	vRoughnessMapUv = ( roughnessMapTransform * vec3( ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_DIFFUSE_ROUGHNESSMAP
	vDiffuseRoughnessMapUv = ( diffuseRoughnessMapTransform * vec3( DIFFUSE_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ANISOTROPYMAP
	vAnisotropyMapUv = ( anisotropyMapTransform * vec3( ANISOTROPYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOATMAP
	vClearcoatMapUv = ( clearcoatMapTransform * vec3( CLEARCOATMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	vClearcoatNormalMapUv = ( clearcoatNormalMapTransform * vec3( CLEARCOAT_NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	vClearcoatRoughnessMapUv = ( clearcoatRoughnessMapTransform * vec3( CLEARCOAT_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCEMAP
	vIridescenceMapUv = ( iridescenceMapTransform * vec3( IRIDESCENCEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	vIridescenceThicknessMapUv = ( iridescenceThicknessMapTransform * vec3( IRIDESCENCE_THICKNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_COLORMAP
	vSheenColorMapUv = ( sheenColorMapTransform * vec3( SHEEN_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	vSheenRoughnessMapUv = ( sheenRoughnessMapTransform * vec3( SHEEN_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULARMAP
	vSpecularMapUv = ( specularMapTransform * vec3( SPECULARMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_COLORMAP
	vSpecularColorMapUv = ( specularColorMapTransform * vec3( SPECULAR_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	vSpecularIntensityMapUv = ( specularIntensityMapTransform * vec3( SPECULAR_INTENSITYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_TRANSMISSIONMAP
	vTransmissionMapUv = ( transmissionMapTransform * vec3( TRANSMISSIONMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_THICKNESSMAP
	vThicknessMapUv = ( thicknessMapTransform * vec3( THICKNESSMAP_UV, 1 ) ).xy;
#endif`,Jc=`#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
	vec4 worldPosition = vec4( transformed, 1.0 );
	#ifdef USE_BATCHING
		worldPosition = batchingMatrix * worldPosition;
	#endif
	#ifdef USE_INSTANCING
		worldPosition = instanceMatrix * worldPosition;
	#endif
	worldPosition = modelMatrix * worldPosition;
#endif`,jc=`varying vec2 vUv;
uniform mat3 uvTransform;
void main() {
	vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	gl_Position = vec4( position.xy, 1.0, 1.0 );
}`,$c=`uniform sampler2D t2D;
uniform float backgroundIntensity;
varying vec2 vUv;
void main() {
	vec4 texColor = texture2D( t2D, vUv );
	#ifdef DECODE_VIDEO_TEXTURE
		texColor = vec4( mix( pow( texColor.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), texColor.rgb * 0.0773993808, vec3( lessThanEqual( texColor.rgb, vec3( 0.04045 ) ) ) ), texColor.w );
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,Qc=`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`,tu=`uniform float backgroundBlurriness;
uniform float backgroundIntensity;
uniform mat3 backgroundRotation;
varying vec3 vWorldDirection;
#include <envmap_common_pars_fragment>
void main() {
	#ifdef ENVMAP_TYPE_PMREM
		vec4 texColor = textureLod( envMap, backgroundRotation * vWorldDirection, roughnessToMip( backgroundBlurriness ) );
	#else
		vec4 texColor = textureCube( envMap, backgroundRotation * vWorldDirection );
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,eu=`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`,nu=`uniform samplerCube tCube;
uniform float tFlip;
uniform float opacity;
varying vec3 vWorldDirection;
void main() {
	vec4 texColor = textureCube( tCube, vec3( tFlip * vWorldDirection.x, vWorldDirection.yz ) );
	gl_FragColor = texColor;
	gl_FragColor.a *= opacity;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,iu=`#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
varying vec2 vHighPrecisionZW;
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vHighPrecisionZW = gl_Position.zw;
}`,ru=`#if DEPTH_PACKING == 3200
	uniform float opacity;
#endif
#include <common>
#include <packing>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
varying vec2 vHighPrecisionZW;
void main() {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#if DEPTH_PACKING == 3200
		diffuseColor.a = opacity;
	#endif
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <logdepthbuf_fragment>
	#ifdef USE_REVERSED_DEPTH_BUFFER
		float fragCoordZ = vHighPrecisionZW[ 0 ] / vHighPrecisionZW[ 1 ];
	#else
		float fragCoordZ = 0.5 * vHighPrecisionZW[ 0 ] / vHighPrecisionZW[ 1 ] + 0.5;
	#endif
	#if DEPTH_PACKING == 3200
		gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );
	#elif DEPTH_PACKING == 3201
		gl_FragColor = packDepthToRGBA( fragCoordZ );
	#elif DEPTH_PACKING == 3202
		gl_FragColor = vec4( packDepthToRGB( fragCoordZ ), 1.0 );
	#elif DEPTH_PACKING == 3203
		gl_FragColor = vec4( packDepthToRG( fragCoordZ ), 0.0, 1.0 );
	#endif
}`,su=`#define DISTANCE
varying vec3 vWorldPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <worldpos_vertex>
	#include <clipping_planes_vertex>
	vWorldPosition = worldPosition.xyz;
}`,ou=`#define DISTANCE
uniform vec3 referencePosition;
uniform float nearDistance;
uniform float farDistance;
varying vec3 vWorldPosition;
#include <common>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	float dist = length( vWorldPosition - referencePosition );
	dist = ( dist - nearDistance ) / ( farDistance - nearDistance );
	dist = saturate( dist );
	gl_FragColor = vec4( dist, 0.0, 0.0, 1.0 );
}`,au=`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
}`,lu=`uniform sampler2D tEquirect;
varying vec3 vWorldDirection;
#include <common>
void main() {
	vec3 direction = normalize( vWorldDirection );
	vec2 sampleUV = equirectUv( direction );
	gl_FragColor = texture2D( tEquirect, sampleUV );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,cu=`uniform float scale;
attribute float lineDistance;
varying float vLineDistance;
#include <common>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	vLineDistance = scale * lineDistance;
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`,uu=`uniform vec3 diffuse;
uniform float opacity;
uniform float dashSize;
uniform float totalSize;
varying float vLineDistance;
#include <common>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	if ( mod( vLineDistance, totalSize ) > dashSize ) {
		discard;
	}
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,hu=`#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinbase_vertex>
		#include <skinnormal_vertex>
		#include <defaultnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <fog_vertex>
}`,fu=`uniform vec3 diffuse;
uniform float opacity;
#ifndef FLAT_SHADED
	varying vec3 vNormal;
#endif
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;
	#else
		reflectedLight.indirectDiffuse += vec3( 1.0 );
	#endif
	#include <aomap_fragment>
	reflectedLight.indirectDiffuse *= diffuseColor.rgb;
	vec3 outgoingLight = reflectedLight.indirectDiffuse;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,du=`#define LAMBERT
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,pu=`#define LAMBERT
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_lambert_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_lambert_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,mu=`#define MATCAP
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <displacementmap_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
	vViewPosition = - mvPosition.xyz;
}`,gu=`#define MATCAP
uniform vec3 diffuse;
uniform float opacity;
uniform sampler2D matcap;
varying vec3 vViewPosition;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	vec3 viewDir = normalize( vViewPosition );
	vec3 x = normalize( vec3( viewDir.z, 0.0, - viewDir.x ) );
	vec3 y = cross( viewDir, x );
	vec2 uv = vec2( dot( x, normal ), dot( y, normal ) ) * 0.495 + 0.5;
	#ifdef USE_MATCAP
		vec4 matcapColor = texture2D( matcap, uv );
	#else
		vec4 matcapColor = vec4( vec3( mix( 0.2, 0.8, uv.y ) ), 1.0 );
	#endif
	vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,xu=`#define NORMAL
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	vViewPosition = - mvPosition.xyz;
#endif
}`,_u=`#define NORMAL
uniform float opacity;
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <uv_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( 0.0, 0.0, 0.0, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	gl_FragColor = vec4( normalize( normal ) * 0.5 + 0.5, diffuseColor.a );
	#ifdef OPAQUE
		gl_FragColor.a = 1.0;
	#endif
}`,Mu=`#define PHONG
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,yu=`#define PHONG
uniform vec3 diffuse;
uniform vec3 emissive;
uniform vec3 specular;
uniform float shininess;
uniform float opacity;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_phong_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_phong_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,bu=`#define STANDARD
varying vec3 vViewPosition;
#ifdef USE_TRANSMISSION
	varying vec3 vWorldPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
#ifdef USE_TRANSMISSION
	vWorldPosition = worldPosition.xyz;
#endif
}`,vu=`#define STANDARD
#ifdef PHYSICAL
	#define IOR
	#define USE_SPECULAR
#endif
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float roughness;
uniform float metalness;
uniform float opacity;
#ifdef IOR
	uniform float ior;
#endif
#ifdef USE_SPECULAR
	uniform float specularIntensity;
	uniform vec3 specularColor;
	#ifdef USE_SPECULAR_COLORMAP
		uniform sampler2D specularColorMap;
	#endif
	#ifdef USE_SPECULAR_INTENSITYMAP
		uniform sampler2D specularIntensityMap;
	#endif
#endif
#ifdef USE_CLEARCOAT
	uniform float clearcoat;
	uniform float clearcoatRoughness;
#endif
#ifdef USE_DIFFUSE_ROUGHNESS
	uniform float diffuseRoughness;
	#ifdef USE_DIFFUSE_ROUGHNESSMAP
		uniform sampler2D diffuseRoughnessMap;
	#endif
#endif
#ifdef USE_DISPERSION
	uniform float dispersion;
#endif
#ifdef USE_RETROREFLECTION
	uniform float retroreflectivity;
#endif
#ifdef USE_IRIDESCENCE
	uniform float iridescence;
	uniform float iridescenceIOR;
	uniform float iridescenceThicknessMinimum;
	uniform float iridescenceThicknessMaximum;
#endif
#ifdef USE_SHEEN
	uniform vec3 sheenColor;
	uniform float sheenRoughness;
	#ifdef USE_SHEEN_COLORMAP
		uniform sampler2D sheenColorMap;
	#endif
	#ifdef USE_SHEEN_ROUGHNESSMAP
		uniform sampler2D sheenRoughnessMap;
	#endif
#endif
#ifdef USE_ANISOTROPY
	uniform vec2 anisotropyVector;
	#ifdef USE_ANISOTROPYMAP
		uniform sampler2D anisotropyMap;
	#endif
#endif
varying vec3 vViewPosition;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <iridescence_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_physical_pars_fragment>
#include <transmission_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <clearcoat_pars_fragment>
#include <iridescence_pars_fragment>
#include <roughnessmap_pars_fragment>
#include <metalnessmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <roughnessmap_fragment>
	#include <metalnessmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <clearcoat_normal_fragment_begin>
	#include <clearcoat_normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_physical_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
	vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
	#include <transmission_fragment>
	vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
	#ifdef USE_SHEEN
 
		outgoingLight = outgoingLight + sheenSpecularDirect + sheenSpecularIndirect;
 
 	#endif
	#ifdef USE_CLEARCOAT
		float dotNVcc = saturate( dot( geometryClearcoatNormal, geometryViewDir ) );
		vec3 Fcc = F_Schlick( material.clearcoatF0, material.clearcoatF90, dotNVcc );
		outgoingLight = outgoingLight * ( 1.0 - material.clearcoat * Fcc ) + ( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat;
	#endif
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,Su=`#define TOON
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,wu=`#define TOON
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <gradientmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_toon_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_toon_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,Eu=`uniform float size;
uniform float scale;
#include <common>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
#ifdef USE_POINTS_UV
	varying vec2 vUv;
	uniform mat3 uvTransform;
#endif
void main() {
	#ifdef USE_POINTS_UV
		vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	#endif
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	gl_PointSize = size;
	#ifdef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) gl_PointSize *= ( scale / - mvPosition.z );
	#endif
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <fog_vertex>
}`,Tu=`uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <color_pars_fragment>
#include <map_particle_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_particle_fragment>
	#include <color_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,Au=`#include <common>
#include <batching_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <shadowmap_pars_vertex>
void main() {
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,Ru=`uniform vec3 color;
uniform float opacity;
#include <common>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <logdepthbuf_pars_fragment>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
void main() {
	#include <logdepthbuf_fragment>
	gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,Cu=`uniform float rotation;
uniform vec2 center;
#include <common>
#include <uv_pars_vertex>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	vec4 mvPosition = modelViewMatrix[ 3 ];
	vec2 scale = vec2( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ) );
	#ifndef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) scale *= - mvPosition.z;
	#endif
	vec2 alignedPosition = ( position.xy - ( center - vec2( 0.5 ) ) ) * scale;
	vec2 rotatedPosition;
	rotatedPosition.x = cos( rotation ) * alignedPosition.x - sin( rotation ) * alignedPosition.y;
	rotatedPosition.y = sin( rotation ) * alignedPosition.x + cos( rotation ) * alignedPosition.y;
	mvPosition.xy += rotatedPosition;
	gl_Position = projectionMatrix * mvPosition;
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`,Iu=`uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`,dt={alphahash_fragment:$a,alphahash_pars_fragment:Qa,alphamap_fragment:tl,alphamap_pars_fragment:el,alphatest_fragment:nl,alphatest_pars_fragment:il,aomap_fragment:rl,aomap_pars_fragment:sl,batching_pars_vertex:ol,batching_vertex:al,begin_vertex:ll,beginnormal_vertex:cl,bsdfs:ul,iridescence_fragment:hl,bumpmap_pars_fragment:fl,clipping_planes_fragment:dl,clipping_planes_pars_fragment:pl,clipping_planes_pars_vertex:ml,clipping_planes_vertex:gl,color_fragment:xl,color_pars_fragment:_l,color_pars_vertex:Ml,color_vertex:yl,common:bl,defaultnormal_vertex:vl,displacementmap_pars_vertex:Sl,displacementmap_vertex:wl,emissivemap_fragment:El,emissivemap_pars_fragment:Tl,colorspace_fragment:Al,colorspace_pars_fragment:Rl,envmap_fragment:Cl,envmap_common_pars_fragment:Il,envmap_pars_fragment:Pl,envmap_pars_vertex:Ll,envmap_physical_pars_fragment:Vl,envmap_vertex:Nl,fog_vertex:Dl,fog_pars_vertex:Fl,fog_fragment:zl,fog_pars_fragment:Ol,gradientmap_pars_fragment:Ul,lightmap_pars_fragment:kl,lights_lambert_fragment:Bl,lights_lambert_pars_fragment:Hl,lights_pars_begin:Gl,lights_toon_fragment:Wl,lights_toon_pars_fragment:ql,lights_phong_fragment:Xl,lights_phong_pars_fragment:Yl,lights_physical_fragment:Kl,lights_physical_pars_fragment:Zl,lights_fragment_begin:Jl,lights_fragment_maps:jl,lights_fragment_end:$l,lightprobes_pars_fragment:Ql,logdepthbuf_fragment:tc,logdepthbuf_pars_fragment:ec,logdepthbuf_pars_vertex:nc,logdepthbuf_vertex:ic,map_fragment:rc,map_pars_fragment:sc,map_particle_fragment:oc,map_particle_pars_fragment:ac,metalnessmap_fragment:lc,metalnessmap_pars_fragment:cc,morphinstance_vertex:uc,morphcolor_vertex:hc,morphnormal_vertex:fc,morphtarget_pars_vertex:dc,morphtarget_vertex:pc,normal_fragment_begin:mc,normal_fragment_maps:gc,normal_pars_fragment:xc,normal_pars_vertex:_c,normal_vertex:Mc,normalmap_pars_fragment:yc,clearcoat_normal_fragment_begin:bc,clearcoat_normal_fragment_maps:vc,clearcoat_pars_fragment:Sc,iridescence_pars_fragment:wc,opaque_fragment:Ec,packing:Tc,premultiplied_alpha_fragment:Ac,project_vertex:Rc,dithering_fragment:Cc,dithering_pars_fragment:Ic,roughnessmap_fragment:Pc,roughnessmap_pars_fragment:Lc,shadowmap_pars_fragment:Nc,shadowmap_pars_vertex:Dc,shadowmap_vertex:Fc,shadowmask_pars_fragment:zc,skinbase_vertex:Oc,skinning_pars_vertex:Uc,skinning_vertex:kc,skinnormal_vertex:Bc,specularmap_fragment:Hc,specularmap_pars_fragment:Gc,tonemapping_fragment:Vc,tonemapping_pars_fragment:Wc,transmission_fragment:qc,transmission_pars_fragment:Xc,uv_pars_fragment:Yc,uv_pars_vertex:Kc,uv_vertex:Zc,worldpos_vertex:Jc,background_vert:jc,background_frag:$c,backgroundCube_vert:Qc,backgroundCube_frag:tu,cube_vert:eu,cube_frag:nu,depth_vert:iu,depth_frag:ru,distance_vert:su,distance_frag:ou,equirect_vert:au,equirect_frag:lu,linedashed_vert:cu,linedashed_frag:uu,meshbasic_vert:hu,meshbasic_frag:fu,meshlambert_vert:du,meshlambert_frag:pu,meshmatcap_vert:mu,meshmatcap_frag:gu,meshnormal_vert:xu,meshnormal_frag:_u,meshphong_vert:Mu,meshphong_frag:yu,meshphysical_vert:bu,meshphysical_frag:vu,meshtoon_vert:Su,meshtoon_frag:wu,points_vert:Eu,points_frag:Tu,shadow_vert:Au,shadow_frag:Ru,sprite_vert:Cu,sprite_frag:Iu},X={common:{diffuse:{value:new xt(16777215)},opacity:{value:1},map:{value:null},mapTransform:{value:new ot},alphaMap:{value:null},alphaMapTransform:{value:new ot},alphaTest:{value:0}},specularmap:{specularMap:{value:null},specularMapTransform:{value:new ot}},envmap:{envMap:{value:null},envMapRotation:{value:new ot},reflectivity:{value:1},ior:{value:1.5},refractionRatio:{value:.98},dfgLUT:{value:null}},aomap:{aoMap:{value:null},aoMapIntensity:{value:1},aoMapTransform:{value:new ot}},lightmap:{lightMap:{value:null},lightMapIntensity:{value:1},lightMapTransform:{value:new ot}},bumpmap:{bumpMap:{value:null},bumpMapTransform:{value:new ot},bumpScale:{value:1}},normalmap:{normalMap:{value:null},normalMapTransform:{value:new ot},normalScale:{value:new wt(1,1)}},displacementmap:{displacementMap:{value:null},displacementMapTransform:{value:new ot},displacementScale:{value:1},displacementBias:{value:0}},emissivemap:{emissiveMap:{value:null},emissiveMapTransform:{value:new ot}},metalnessmap:{metalnessMap:{value:null},metalnessMapTransform:{value:new ot}},roughnessmap:{roughnessMap:{value:null},roughnessMapTransform:{value:new ot}},gradientmap:{gradientMap:{value:null}},fog:{fogDensity:{value:25e-5},fogNear:{value:1},fogFar:{value:2e3},fogColor:{value:new xt(16777215)}},lights:{ambientLightColor:{value:[]},lightProbe:{value:[]},sunLights:{value:[],properties:{direction:{},color:{}}},sunLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},sunShadowMatrix:{value:[]},sunShadowCascade:{value:[]},directionalLights:{value:[],properties:{direction:{},color:{}}},directionalLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},directionalShadowMatrix:{value:[]},spotLights:{value:[],properties:{color:{},position:{},direction:{},distance:{},coneCos:{},penumbraCos:{},decay:{}}},spotLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},spotLightMap:{value:[]},spotLightMatrix:{value:[]},pointLights:{value:[],properties:{color:{},position:{},decay:{},distance:{}}},pointLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{},shadowCameraNear:{},shadowCameraFar:{}}},pointShadowMatrix:{value:[]},hemisphereLights:{value:[],properties:{direction:{},skyColor:{},groundColor:{}}},rectAreaLights:{value:[],properties:{color:{},position:{},width:{},height:{}}},ltc_1:{value:null},ltc_2:{value:null},probesSH:{value:[]},probesMin:{value:[]},probesMax:{value:[]},probesResolution:{value:[]}},points:{diffuse:{value:new xt(16777215)},opacity:{value:1},size:{value:1},scale:{value:1},map:{value:null},alphaMap:{value:null},alphaMapTransform:{value:new ot},alphaTest:{value:0},uvTransform:{value:new ot}},sprite:{diffuse:{value:new xt(16777215)},opacity:{value:1},center:{value:new wt(.5,.5)},rotation:{value:0},map:{value:null},mapTransform:{value:new ot},alphaMap:{value:null},alphaMapTransform:{value:new ot},alphaTest:{value:0}}},Qs={basic:{uniforms:Ht([X.common,X.specularmap,X.envmap,X.aomap,X.lightmap,X.fog]),vertexShader:dt.meshbasic_vert,fragmentShader:dt.meshbasic_frag},lambert:{uniforms:Ht([X.common,X.specularmap,X.envmap,X.aomap,X.lightmap,X.emissivemap,X.bumpmap,X.normalmap,X.displacementmap,X.fog,X.lights,{emissive:{value:new xt(0)},envMapIntensity:{value:1}}]),vertexShader:dt.meshlambert_vert,fragmentShader:dt.meshlambert_frag},phong:{uniforms:Ht([X.common,X.specularmap,X.envmap,X.aomap,X.lightmap,X.emissivemap,X.bumpmap,X.normalmap,X.displacementmap,X.fog,X.lights,{emissive:{value:new xt(0)},specular:{value:new xt(1118481)},shininess:{value:30},envMapIntensity:{value:1}}]),vertexShader:dt.meshphong_vert,fragmentShader:dt.meshphong_frag},standard:{uniforms:Ht([X.common,X.envmap,X.aomap,X.lightmap,X.emissivemap,X.bumpmap,X.normalmap,X.displacementmap,X.roughnessmap,X.metalnessmap,X.fog,X.lights,{emissive:{value:new xt(0)},roughness:{value:1},metalness:{value:0},envMapIntensity:{value:1}}]),vertexShader:dt.meshphysical_vert,fragmentShader:dt.meshphysical_frag},toon:{uniforms:Ht([X.common,X.aomap,X.lightmap,X.emissivemap,X.bumpmap,X.normalmap,X.displacementmap,X.gradientmap,X.fog,X.lights,{emissive:{value:new xt(0)}}]),vertexShader:dt.meshtoon_vert,fragmentShader:dt.meshtoon_frag},matcap:{uniforms:Ht([X.common,X.bumpmap,X.normalmap,X.displacementmap,X.fog,{matcap:{value:null}}]),vertexShader:dt.meshmatcap_vert,fragmentShader:dt.meshmatcap_frag},points:{uniforms:Ht([X.points,X.fog]),vertexShader:dt.points_vert,fragmentShader:dt.points_frag},dashed:{uniforms:Ht([X.common,X.fog,{scale:{value:1},dashSize:{value:1},totalSize:{value:2}}]),vertexShader:dt.linedashed_vert,fragmentShader:dt.linedashed_frag},depth:{uniforms:Ht([X.common,X.displacementmap]),vertexShader:dt.depth_vert,fragmentShader:dt.depth_frag},normal:{uniforms:Ht([X.common,X.bumpmap,X.normalmap,X.displacementmap,{opacity:{value:1}}]),vertexShader:dt.meshnormal_vert,fragmentShader:dt.meshnormal_frag},sprite:{uniforms:Ht([X.sprite,X.fog]),vertexShader:dt.sprite_vert,fragmentShader:dt.sprite_frag},background:{uniforms:{uvTransform:{value:new ot},t2D:{value:null},backgroundIntensity:{value:1}},vertexShader:dt.background_vert,fragmentShader:dt.background_frag},backgroundCube:{uniforms:{envMap:{value:null},backgroundBlurriness:{value:0},backgroundIntensity:{value:1},backgroundRotation:{value:new ot}},vertexShader:dt.backgroundCube_vert,fragmentShader:dt.backgroundCube_frag},cube:{uniforms:{tCube:{value:null},tFlip:{value:-1},opacity:{value:1}},vertexShader:dt.cube_vert,fragmentShader:dt.cube_frag},equirect:{uniforms:{tEquirect:{value:null}},vertexShader:dt.equirect_vert,fragmentShader:dt.equirect_frag},distance:{uniforms:Ht([X.common,X.displacementmap,{referencePosition:{value:new k},nearDistance:{value:1},farDistance:{value:1e3}}]),vertexShader:dt.distance_vert,fragmentShader:dt.distance_frag},shadow:{uniforms:Ht([X.lights,X.fog,{color:{value:new xt(0)},opacity:{value:1}}]),vertexShader:dt.shadow_vert,fragmentShader:dt.shadow_frag}};Qs.physical={uniforms:Ht([Qs.standard.uniforms,{clearcoat:{value:0},clearcoatMap:{value:null},clearcoatMapTransform:{value:new ot},clearcoatNormalMap:{value:null},clearcoatNormalMapTransform:{value:new ot},clearcoatNormalScale:{value:new wt(1,1)},clearcoatRoughness:{value:0},clearcoatRoughnessMap:{value:null},clearcoatRoughnessMapTransform:{value:new ot},diffuseRoughness:{value:0},diffuseRoughnessMap:{value:null},diffuseRoughnessMapTransform:{value:new ot},dispersion:{value:0},retroreflectivity:{value:0},iridescence:{value:0},iridescenceMap:{value:null},iridescenceMapTransform:{value:new ot},iridescenceIOR:{value:1.3},iridescenceThicknessMinimum:{value:100},iridescenceThicknessMaximum:{value:400},iridescenceThicknessMap:{value:null},iridescenceThicknessMapTransform:{value:new ot},sheen:{value:0},sheenColor:{value:new xt(0)},sheenColorMap:{value:null},sheenColorMapTransform:{value:new ot},sheenRoughness:{value:1},sheenRoughnessMap:{value:null},sheenRoughnessMapTransform:{value:new ot},transmission:{value:0},transmissionMap:{value:null},transmissionMapTransform:{value:new ot},transmissionSamplerSize:{value:new wt},transmissionSamplerMap:{value:null},thickness:{value:0},thicknessMap:{value:null},thicknessMapTransform:{value:new ot},attenuationDistance:{value:0},attenuationColor:{value:new xt(0)},specularColor:{value:new xt(1,1,1)},specularColorMap:{value:null},specularColorMapTransform:{value:new ot},specularIntensity:{value:1},specularIntensityMap:{value:null},specularIntensityMapTransform:{value:new ot},anisotropyVector:{value:new wt},anisotropyMap:{value:null},anisotropyMapTransform:{value:new ot}}]),vertexShader:dt.meshphysical_vert,fragmentShader:dt.meshphysical_frag};var Pu=new ot;Pu.set(-1,0,0,0,1,0,0,0,1);var Xx={[Sr]:"LINEAR_TONE_MAPPING",[wr]:"REINHARD_TONE_MAPPING",[Er]:"CINEON_TONE_MAPPING",[Tr]:"ACES_FILMIC_TONE_MAPPING",[Rr]:"AGX_TONE_MAPPING",[Cr]:"NEUTRAL_TONE_MAPPING",[Ar]:"CUSTOM_TONE_MAPPING"};var Yx=new Float32Array(16),Kx=new Float32Array(9),Zx=new Float32Array(4);var Jx={[Sr]:"Linear",[wr]:"Reinhard",[Er]:"Cineon",[Tr]:"ACESFilmic",[Rr]:"AgX",[Cr]:"Neutral",[Ar]:"Custom"};var jx={[Ps]:"SHADOWMAP_TYPE_PCF",[Ls]:"SHADOWMAP_TYPE_VSM"};var $x={[Hs]:"ENVMAP_MODE_REFRACTION"};var Qx={[Us]:"ENVMAP_BLENDING_MULTIPLY",[ks]:"ENVMAP_BLENDING_MIX",[Bs]:"ENVMAP_BLENDING_ADD"};var Lu=new ot;Lu.set(-1,0,0,0,1,0,0,0,1);var t1=new Uint16Array([12469,15057,12620,14925,13266,14620,13807,14376,14323,13990,14545,13625,14713,13328,14840,12882,14931,12528,14996,12233,15039,11829,15066,11525,15080,11295,15085,10976,15082,10705,15073,10495,13880,14564,13898,14542,13977,14430,14158,14124,14393,13732,14556,13410,14702,12996,14814,12596,14891,12291,14937,11834,14957,11489,14958,11194,14943,10803,14921,10506,14893,10278,14858,9960,14484,14039,14487,14025,14499,13941,14524,13740,14574,13468,14654,13106,14743,12678,14818,12344,14867,11893,14889,11509,14893,11180,14881,10751,14852,10428,14812,10128,14765,9754,14712,9466,14764,13480,14764,13475,14766,13440,14766,13347,14769,13070,14786,12713,14816,12387,14844,11957,14860,11549,14868,11215,14855,10751,14825,10403,14782,10044,14729,9651,14666,9352,14599,9029,14967,12835,14966,12831,14963,12804,14954,12723,14936,12564,14917,12347,14900,11958,14886,11569,14878,11247,14859,10765,14828,10401,14784,10011,14727,9600,14660,9289,14586,8893,14508,8533,15111,12234,15110,12234,15104,12216,15092,12156,15067,12010,15028,11776,14981,11500,14942,11205,14902,10752,14861,10393,14812,9991,14752,9570,14682,9252,14603,8808,14519,8445,14431,8145,15209,11449,15208,11451,15202,11451,15190,11438,15163,11384,15117,11274,15055,10979,14994,10648,14932,10343,14871,9936,14803,9532,14729,9218,14645,8742,14556,8381,14461,8020,14365,7603,15273,10603,15272,10607,15267,10619,15256,10631,15231,10614,15182,10535,15118,10389,15042,10167,14963,9787,14883,9447,14800,9115,14710,8665,14615,8318,14514,7911,14411,7507,14279,7198,15314,9675,15313,9683,15309,9712,15298,9759,15277,9797,15229,9773,15166,9668,15084,9487,14995,9274,14898,8910,14800,8539,14697,8234,14590,7790,14479,7409,14367,7067,14178,6621,15337,8619,15337,8631,15333,8677,15325,8769,15305,8871,15264,8940,15202,8909,15119,8775,15022,8565,14916,8328,14804,8009,14688,7614,14569,7287,14448,6888,14321,6483,14088,6171,15350,7402,15350,7419,15347,7480,15340,7613,15322,7804,15287,7973,15229,8057,15148,8012,15046,7846,14933,7611,14810,7357,14682,7069,14552,6656,14421,6316,14251,5948,14007,5528,15356,5942,15356,5977,15353,6119,15348,6294,15332,6551,15302,6824,15249,7044,15171,7122,15070,7050,14949,6861,14818,6611,14679,6349,14538,6067,14398,5651,14189,5311,13935,4958,15359,4123,15359,4153,15356,4296,15353,4646,15338,5160,15311,5508,15263,5829,15188,6042,15088,6094,14966,6001,14826,5796,14678,5543,14527,5287,14377,4985,14133,4586,13869,4257,15360,1563,15360,1642,15358,2076,15354,2636,15341,3350,15317,4019,15273,4429,15203,4732,15105,4911,14981,4932,14836,4818,14679,4621,14517,4386,14359,4156,14083,3795,13808,3437,15360,122,15360,137,15358,285,15355,636,15344,1274,15322,2177,15281,2765,15215,3223,15120,3451,14995,3569,14846,3567,14681,3466,14511,3305,14344,3121,14037,2800,13753,2467,15360,0,15360,1,15359,21,15355,89,15346,253,15325,479,15287,796,15225,1148,15133,1492,15008,1749,14856,1882,14685,1886,14506,1783,14324,1608,13996,1398,13702,1183]);var to=new Map;function K(r){let t=to.get(r);if(!t){let e=new xt().setHex(r);t=[e.r,e.g,e.b],to.set(r,t)}return t}var Ot=class{constructor(){this.p=[],this.n=[],this.c=[],this.k=[],this.uv=[],this.i=[],this.count=0}vert(t,e,n,i,s,o,a,u,l=0,c=0){return this.p.push(t,e,n),this.n.push(i,s,o),this.c.push(a[0],a[1],a[2]),this.k.push(u),this.uv.push(l,c),this.count++}tri(t,e,n){this.i.push(t,e,n)}geo(t,e,n,i=null,s=0,o=0){i&&t.applyMatrix4(i),t.attributes.normal||t.computeVertexNormals();let a=K(e),u=t.attributes.position,l=t.attributes.normal,c=this.count;for(let h=0;h<u.count;h++)this.vert(u.getX(h),u.getY(h),u.getZ(h),l.getX(h),l.getY(h),l.getZ(h),a,n,s,o);if(t.index){let h=t.index.array;for(let f=0;f<h.length;f++)this.i.push(c+h[f])}else for(let h=0;h<u.count;h++)this.i.push(c+h);t.dispose()}get triangles(){return this.i.length/3}build(){let t=new Vt;return t.setAttribute("position",new ct(this.p,3)),t.setAttribute("normal",new ct(this.n,3)),t.setAttribute("color",new ct(this.c,3)),t.setAttribute("aCls",new ct(this.k,1)),t.setAttribute("uv",new ct(this.uv,2)),t.setIndex(this.count>65535?new on(this.i,1):new sn(this.i,1)),t.computeBoundingSphere(),t.computeBoundingBox(),t}};function le(r,t,e,n={}){let i=n.normals||null,s=n.normalsLo||null,o=n.normalCrease==null?.5:n.normalCrease,a=!!n.diag,u=n.crease==null?.62:n.crease,l=n.offset||0,c=!!n.flip,h=!!n.wrap,f=t.length,d=t[0].length,x=f-1,g=d-1,p=new Float64Array(x*g),m=new Float64Array(x*g),M=new Float64Array(x*g),_=new Float64Array(x*g);for(let v=0;v<x;v++)for(let w=0;w<g;w++){let T=t[v][w],P=t[v+1][w],A=t[v+1][w+1],C=t[v][w+1],L=A[0]-T[0],O=A[1]-T[1],z=A[2]-T[2],B=C[0]-P[0],N=C[1]-P[1],G=C[2]-P[2],V=O*G-z*N,q=z*B-L*G,Y=L*N-O*B;c&&(V=-V,q=-q,Y=-Y);let F=v*g+w,W=Math.hypot(V,q,Y);p[F]=V,m[F]=q,M[F]=Y,_[F]=W}let b=1e-9,S=[0,0,0],E=[0,0,0],I=[0,0,0];function R(v,w,T){let P=p[T]/_[T],A=m[T]/_[T],C=M[T]/_[T],O=(s&&w===T%g+1?s[v][w]:null)||(i?i[v][w]:null);if(O&&O[0]*P+O[1]*A+O[2]*C>=o)return O;let z=0,B=0,N=0;for(let V=v-1;V<=v;V++){let q=V;if(h)q=(V+x)%x;else if(q<0||q>=x)continue;for(let Y=w-1;Y<=w;Y++){if(Y<0||Y>=g)continue;let F=q*g+Y,W=_[F];W<b||(p[F]*P+m[F]*A+M[F]*C)/W<u||(z+=p[F],B+=m[F],N+=M[F])}}let G=Math.hypot(z,B,N)||1;return I[0]=z/G,I[1]=B/G,I[2]=N/G,I}for(let v=0;v<x;v++)for(let w=0;w<g;w++){let T=v*g+w,P=_[T];if(P<1e-7)continue;let A=t[v][w],C=t[v+1][w],L=t[v+1][w+1],O=t[v][w+1];S[0]=(A[0]+C[0]+L[0]+O[0])/4,S[1]=(A[1]+C[1]+L[1]+O[1])/4,S[2]=(A[2]+C[2]+L[2]+O[2])/4,E[0]=p[T]/P,E[1]=m[T]/P,E[2]=M[T]/P;let z=e(v,w,S,E);if(!z)continue;let B=[[A,v,w],[C,v+1,w],[L,v+1,w+1],[O,v,w+1]],N=[];for(let[V,q,Y]of B){let F=R(q,Y,T);N.push(r.vert(V[0]+F[0]*l,V[1]+F[1]*l,V[2]+F[2]*l,F[0],F[1],F[2],z.col,z.cls,z.u||0,z.v||0))}let G=a&&(C[0]-O[0])**2+(C[1]-O[1])**2+(C[2]-O[2])**2<((A[0]-L[0])**2+(A[1]-L[1])**2+(A[2]-L[2])**2)*.98;if(n.cull){let V=[A,C,L,O],q=G?[[1,2,3],[1,3,0]]:[[0,1,2],[0,2,3]];for(let[Y,F,W]of q)Br(V[Y],V[F])||Br(V[F],V[W])||Br(V[Y],V[W])||(c?r.tri(N[Y],N[W],N[F]):r.tri(N[Y],N[F],N[W]))}else G&&c?(r.tri(N[1],N[3],N[2]),r.tri(N[1],N[0],N[3])):G?(r.tri(N[1],N[2],N[3]),r.tri(N[1],N[3],N[0])):c?(r.tri(N[0],N[2],N[1]),r.tri(N[0],N[3],N[2])):(r.tri(N[0],N[1],N[2]),r.tri(N[0],N[2],N[3]))}}function Br(r,t){return(r[0]-t[0])**2+(r[1]-t[1])**2+(r[2]-t[2])**2<1e-12}function Ne(r){let t=r.length,e=r.map(o=>o[0]),n=r.map(o=>o[1]);if(t===1)return()=>n[0];let i=[],s=new Array(t);for(let o=0;o<t-1;o++)i.push((n[o+1]-n[o])/(e[o+1]-e[o]));s[0]=i[0],s[t-1]=i[t-2];for(let o=1;o<t-1;o++)s[o]=i[o-1]*i[o]<=0?0:(i[o-1]+i[o])/2;for(let o=0;o<t-1;o++){if(i[o]===0){s[o]=0,s[o+1]=0;continue}let a=s[o]/i[o],u=s[o+1]/i[o],l=a*a+u*u;if(l>9){let c=3/Math.sqrt(l);s[o]=c*a*i[o],s[o+1]=c*u*i[o]}}return o=>{if(o<=e[0])return n[0];if(o>=e[t-1])return n[t-1];let a=0;for(;a<t-2&&o>e[a+1];)a++;let u=e[a+1]-e[a],l=(o-e[a])/u,c=l*l,h=c*l;return(2*h-3*c+1)*n[a]+(h-2*c+l)*u*s[a]+(-2*h+3*c)*n[a+1]+(h-c)*u*s[a+1]}}function wi(r,t=.0015){r.sort((n,i)=>n-i);let e=[];for(let n of r)(!e.length||n-e[e.length-1]>t)&&e.push(n);return e}function me(r,t){return Math.sign(r)*Math.pow(Math.abs(r),t)}function ge(r,t,e,n,i={}){let s=[],o=i.phase||0;for(let a=0;a<=e;a++){let u=o+a/e*Math.PI*2,l=Math.cos(u),c=Math.sin(u);s.push(t.map(([h,f])=>[h*l,h*c,f]))}le(r,s,(a,u)=>n(a,u),{crease:i.crease==null?.5:i.crease,flip:!!i.flip,wrap:!0})}var eo=[["Signal red",12721951],["Sunset orange",14836266],["Taxi yellow",15251488],["Lime",8373279],["Palm green",2062916],["Teal",1476479],["Sky blue",4168672],["Royal blue",2047912],["Violet",6963136],["Hot pink",14696588],["White",15790318],["Silver",11120308],["Gunmetal",4869975],["Black",1184534],["Sand",13218954],["Burgundy",7214372]],no=[["Gloss",.12,.38,1,.06,0,0],["Metallic",.6,.3,1,.05,0,0],["Matte",.05,.85,.04,.6,0,0],["Satin",.3,.55,.3,.3,0,0],["Pearl",.45,.22,1,.02,5,0],["Chrome",1,.06,1,.02,15,0],["Candy",.8,.16,1,.01,0,10]],io=[["Factory",16777215,0],["Black",2369066,0],["White",16053488,0],["Bronze",11565628,0],["Red",12722722,0],["Gold",14857530,10]],ro=[["Clear",0],["Light",.35],["Dark",.6],["Limo",.85]],so=[["None",-1,0],["Twin white",15921904,1],["Twin black",1052948,1],["Center red",12721951,2],["Center gold",14857530,2]],Ei=[["Varga Special",12858908,"look-varga"],["Tide gold",14263584,"car-bigtide"]],oo=[["Coral",16735835],["Turquoise",1688512],["Deep purple",2823504],["Seafoam",9427392],["Sunset gold",16757304]],Nu=eo.length+Ei.length,ao=[["Flamingo",16744360],["Lagoon",1024945],["Mango",16752412],["Orchid",11888088],["Key lime",13166154],["Midnight surf",1323100]],Du=Nu+oo.length;var o1={paint:Du+ao.length,finish:no.length,wheels:io.length,tint:ro.length,decal:so.length};var a1=Object.freeze([...eo,...Ei.map(r=>[r[0],r[1]]),...oo,...ao]);var Fu=16777216,zu=268435456;function Hr(r,t=0,e=0){return(r&16777215)+(t&15)*Fu+(e&7)*zu}var l1=Hr(Ei[0][1],6,1),c1=Hr(Ei[1][1],5,0);var y={PAINT:0,LIVERY:1,TRIM:2,CHROME:3,GLASS:4,RUBBER:5,ALLOY:6,PLATE:7,GLOW:8,SHADOW:9,CABIN:10},S1={uLamp:{value:0},uRim:{value:new xt(1,1,1)},uDecal:{value:new Tn(0,0,0,0)},uRubber:{value:new xt(.035,.035,.038)},uGloss:{value:new k(1,1,1)},uSkyRefl:{value:1}};var Ou=new Set,lo=null,Uu=1;function ku(r){return Ou.add(r),lo&&(r.envMap=lo,r.envMapIntensity=Uu*(r.userData.envScale||1)),r}var Ti=new xt;var w1={value:new xt(.014,.014,.016)};var Bu=146,Hu=26,E1={value:new wt(Bu,Hu)},Gu=17,Vu=6;var T1={value:new wt(Gu,Vu)};function Wu(r){let t=r.length<=4?8:16,e=new Uint8Array(t*4);for(let i=0;i<t;i++)e[i*4+3]=255;let n=new an(e,t,1,Nn);return n.magFilter=rn,n.minFilter=rn,qu(n,r),n}function qu(r,t){let e=r.image.data,n=r.image.width/2;for(let i=0;i<t.length;i++){Ti.setHex(t[i]);let s=(i<4?i:n+i-4)*4;e[s]=Math.round(Ti.r*255),e[s+1]=Math.round(Ti.g*255),e[s+2]=Math.round(Ti.b*255)}r.needsUpdate=!0}var co={R:[30,17,17,30,20,18,17],W:[17,17,17,21,21,21,10],"-":[0,0,0,31,0,0,0],4:[2,6,10,18,31,2,2],8:[14,17,17,14,17,17,14],2:[14,17,1,2,4,8,31],1:[4,12,4,4,4,4,14],T:[31,4,4,4,4,4,4],A:[14,17,17,31,17,17,17],X:[17,17,10,4,10,17,17],I:[14,4,4,4,4,4,14],S:[15,16,16,14,1,1,30],C:[14,17,16,16,16,17,14],H:[17,17,17,31,17,17,17],O:[14,17,17,17,17,17,14],L:[16,16,16,16,16,16,31],N:[17,25,21,19,17,17,17],B:[30,17,17,30,17,17,30],U:[17,17,17,17,17,17,14],P:[30,17,17,30,16,16,16]},uo="SUN 482",ln={taxi:{half:0,row:"top",text:"TAXI",bg:16042012,fg:1315860},school:{half:0,row:"low",text:"SCHOOL",bg:15905792,fg:1315860},bus:{half:1,row:"top",text:"BUS",bg:15905792,fg:1315860},stop:{half:1,row:"low",text:"STOP",bg:12849692,fg:16053492}};function mo(r){let t=ln[r],e=80+Math.floor((48-t.text.length*6+1)/2)-1,n=e+t.text.length*6+1,i=t.row==="top"?0:24;return{u0:(e+.5)/128,u1:(n-.5)/128,v0:(i+.5)/32,v1:(i+7.5)/32,half:t.half,bg:t.bg}}function Vr(r,t=-1){let i=new Uint8Array(16384),s=(a,u,l)=>{let c=(u*128+a)*4;i[c]=l>>16&255,i[c+1]=l>>8&255,i[c+2]=l&255,i[c+3]=255};for(let a=0;a<32;a++){for(let u=0;u<80;u++)s(u,a,r[u>>4]);for(let u=80;u<128;u++){let l=a===8||a===23||u===80||u===127;s(u,a,a<8||a>23?2105892:l?2763824:15329244)}}let o=80+Math.floor((48-uo.length*6+1)/2);for(let a of uo){let u=co[a];if(u)for(let l=0;l<7;l++)for(let c=0;c<5;c++)u[l]&16>>c&&s(o+c,19-l,1447964);o+=6}for(let a in ln){let u=ln[a];if(u.half!==t)continue;let l=u.row==="top"?0:24;for(let h=l;h<l+8;h++)for(let f=80;f<128;f++)s(f,h,u.bg);let c=80+Math.floor((48-u.text.length*6+1)/2);for(let h of u.text){let f=co[h];for(let d=0;d<7;d++)for(let x=0;x<5;x++)f[d]&16>>x&&s(c+x,l+7-d,u.fg);c+=6}}return i}function ho(r,t){let e=new an(r,t,32,Nn);return e.magFilter=Ln,e.minFilter=Ln,e.colorSpace=Gt,e.needsUpdate=!0,e}var Xu=[14673130,14673130,15659250,14196816,6975608],Yu=[9049626,9076352,12618298,9049626,4851724],Ku=[9050654,1714826,15263976,1710878,1710878];function Zu(){let r=Vr(Xu,0),t=Vr(Yu,1),e=new Uint8Array(256*32*4);for(let n=0;n<32;n++)e.set(r.subarray(n*512,n*512+512),n*1024),e.set(t.subarray(n*512,n*512+512),n*1024+512);return e}var Gr={};function Ju(r){return Gr[r]||(Gr[r]=r==="bar"?ho(Vr(Ku),128):ho(Zu(),256)),Gr[r]}var ju=[2369580,2369580,14214384,5911560],$u=[16777215,16777215,16777215,9062922],Qu=3802117,th=5899011,fo=11535876,eh=0,nh=16777215,ih=0,po=16753700,Be={pair:[]};function zn(r,t){let e=Wu(r),n=new In({map:Ju(t),emissiveMap:e,emissive:16777215,emissiveIntensity:2.4,metalness:.35,roughness:.14});return n.userData.envScale=1.4,ku(n)}function rh(r,t,e){let n=e?$u:ju,i=e?th:Qu,s=t&1,o=t&2,a=t&4;return[r?1053204:n[0],n[1],n[2],a?po:n[3],s?fo:i,o?nh:eh,a?po:ih,s?fo:i]}for(let r=0;r<2;r++)for(let t=0;t<8;t++)Be.pair[r*8+t]=zn(rh(r,t,!1),"pair");Be.off=zn([0,0,0,0,0,0,0,0],"pair");Be.off.color.setHex(1710102);Be.off.roughness=.7;Be.bar0=zn([1180163,132114,0,0],"bar");Be.bar1=zn([16722464,132114,16777215,0],"bar");Be.bar2=zn([1180163,2776319,16777215,0],"bar");var xe={"ember-428":{base:"muscle",label:"Ember 428",factoryFinish:1,color:16738079,district:"midtown"},"voltline-gt":{base:"muscle",label:"Voltline GT",factoryFinish:1,color:5974662,district:"downtown"},keyrunner:{base:"sports",label:"Keyrunner",factoryFinish:0,color:16735835,district:"downtown"},"baywood-grand":{base:"sedan",label:"Baywood Grand",factoryFinish:4,color:1920924,district:"downtown"},tradewind:{base:"pickup",label:"Tradewind",factoryFinish:3,color:15051554,district:"beach"},"causeway-xl":{base:"suv",label:"Causeway XL",factoryFinish:1,color:3746149,district:"beach"},"pocket-coupe":{base:"compact",label:"Pocket Coupe",factoryFinish:4,color:1688512,district:"downtown"},"harbor-patrol":{base:"police",label:"Harbor Patrol",factoryFinish:0,color:15921126,district:"midtown"}};var sh=1381665,Ai=15000028;function go({sports:r,muscle:t,convertible:e}){return{vesper:{...r,flare:.051,q:2.35,crownDrop:.02,hood:.24,lip:!1,wing:!0,sideIntake:!0,seams:[.2,-.1],gh:{...r.gh,xC:-.205,xA:.225,xR0:-.025,xR1:.085,base:.77,tumble:.54},top:[[-.5,.61],[-.485,.758],[-.44,.79],[-.31,.78],[-.18,.73],[0,.675],[.18,.65],[.32,.625],[.42,.57],[.48,.48],[.5,.42]],exhaust:{n:2,z:.11},rimSpec:{spokes:7,kind:"thin",rim:13149302},seat:1397851,tire:.3},outlaw:{...t,dome:!1,ducktail:!0,skirt:!0,flare:.052,q:3.7,gh:{...t.gh,xC:-.39,xR0:-.18,xR1:-.055,base:.88,tumble:.46},top:[[-.5,.64],[-.482,.73],[-.42,.75],[-.31,.74],[-.12,.71],[.13,.71],[.32,.7],[.45,.68],[.487,.66],[.5,.61]],boot:-.406,rimSpec:{spokes:6,kind:"wide",rim:5460835},seat:6825271,tire:.3},solstice:{...e,chrome:!0,flare:.044,q:2.55,gh:{...e.gh,xR1:.054,base:.86,tumble:.22},top:[[-.5,.62],[-.478,.706],[-.41,.73],[-.28,.72],[-.19,.7],[.17,.68],[.33,.67],[.43,.65],[.47,.61],[.4838,.56]],rimSpec:{spokes:9,kind:"thin",rim:Ai},seat:16769721}}}function xo({sports:r,muscle:t,convertible:e}){return{vesper:{...r,head:{...r.head,q:[.39,.96],f:[.6,.76],slant:.17,taper:.58},tail:{...r.tail,q:[.12,.9],f:[.56,.79],units:"bar",slant:0}},outlaw:{...t,head:{...t.head,units:!1,drl:"L",f:[.54,.79]},grille:{...t.grille,slats:4},tail:{...t.tail,q:[.36,.94],units:"ring",e:3}},solstice:{...e,head:{...t.head,q:[.51,.93],e:2,f:[.44,.85]},grille:{...e.grille,slats:6,slatHex:Ai},tail:{...e.tail,q:[.62,.95],f:[.43,.86],e:2,bar:!1,units:"ring"}}}}function _o(r,t,e,n,i,s){let{L:o,S:a}=t;function u(l,c,h,f,d,x){let g=[],p=[];for(let m=0;m<=12;m++){let M=(l+(c-l)*m/12)*o;g.push([M,n(t,M,h),h]),p.push(i(t,M,h))}e(r,g,p,f,.006,d,x)}for(let l of[-1,1])if(a.open)u(-.46,-.26,l*.59,.018,Ai,y.CHROME),u(.19,.45,l*.55,.017,Ai,y.CHROME);else if(a.wing){u(.305,.417,l*.38,.079,sh,y.TRIM),u(.305,.417,l*.47,.009,15053674,y.ALLOY);for(let c=0;c<3;c++){let h=(.325+c*.034)*o,f=l*.38;s(r,3686476,y.TRIM,.034,.017,.145,h,n(t,h,f)+.009,f)}}else for(let[c,h]of[[.136,.477],[-.48,-.41]])u(c,h,l*.165,.126,592400,y.TRIM),u(c,h,l*.32,.01,16763276,y.LIVERY)}var J=16777215,dn=394759,et=1316119,_e=723981,Mo=725270,oh=1317924,yo=2500134,gt=14211806,Ni=723723,Ri=3946805,bo=1974049,ah=5591372,lh=2368289,Li=8008488,vo=4865331,Wr={pF:6,pR:7,flare:.032,q:3.4,lean:[.13,.07,.07,.1],hoodCrease:[.22,.44,.012],top:[[-.5,.56],[-.492,.64],[-.475,.675],[-.44,.682],[-.36,.672],[-.3,.665],[.2,.615],[.3,.59],[.4,.56],[.46,.535],[.49,.5],[.5,.44]],belt:[[-.5,.52],[-.49,.6],[-.465,.635],[-.4,.645],[-.3,.64],[0,.605],[.2,.575],[.38,.535],[.46,.505],[.49,.47],[.5,.42]],bottom:[[-.5,.24],[-.465,.135],[.44,.125],[.5,.2]],gh:{xC:-.35,xR0:-.205,xR1:-.015,xA:.205,roof:1,base:.885,tumble:.42,crown:.035,side:[-.29,.168],b:[-.088,-.062],rear:!0},seams:[.205,-.07,-.215],hood:.235,boot:-.37,lip:!0,exhaust:{n:2,z:.3}},Ut={sedan:Wr,nightheron:{...Wr,lean:[.12,.07,.05,.1],flare:.04,face:"policeOld",top:[[-.5,.55],[-.49,.62],[-.47,.645],[-.44,.65],[-.38,.648],[.2,.6],[.3,.575],[.4,.545],[.46,.52],[.49,.49],[.5,.43]],belt:[[-.5,.51],[-.49,.585],[-.465,.615],[-.4,.625],[-.3,.62],[0,.6],[.2,.565],[.38,.525],[.46,.495],[.49,.46],[.5,.41]],gh:{xC:-.425,xR0:-.13,xR1:-.01,xA:.2,roof:.96,base:.86,tumble:.5,crown:.035,side:[-.33,.165],b:[-.088,-.062],rear:!0},boot:-.45,wingLip:!0},taxi:{pF:10,pR:11,flare:.012,q:4.6,lean:[.05,.05,.03,.05],top:[[-.5,.6],[-.495,.645],[-.48,.66],[-.35,.665],[-.3,.665],[.2,.63],[.42,.61],[.48,.598],[.5,.56]],belt:[[-.5,.58],[-.49,.625],[-.47,.64],[-.3,.64],[.2,.61],[.42,.592],[.48,.58],[.5,.54]],bottom:[[-.5,.23],[-.47,.15],[.45,.14],[.5,.21]],gh:{xC:-.315,xR0:-.215,xR1:.065,xA:.2,roof:1,base:.9,tumble:.26,crown:.022,side:[-.29,.168],b:[-.075,-.05],rear:!0},seams:[.195,-.06,-.21],hood:.22,boot:-.335,exhaust:{n:1,z:.3}},police:{...Wr,lean:[.09,.06,.06,.08],flare:.028,pushBar:!0,lip:!1,face:"police",top:[[-.5,.58],[-.492,.65],[-.475,.672],[-.44,.676],[-.36,.668],[-.3,.662],[.2,.62],[.3,.6],[.4,.575],[.46,.55],[.49,.52],[.5,.47]],belt:[[-.5,.55],[-.49,.61],[-.465,.635],[-.4,.64],[-.3,.635],[0,.61],[.2,.585],[.38,.55],[.46,.525],[.49,.495],[.5,.45]],gh:{xC:-.34,xR0:-.215,xR1:0,xA:.205,roof:.985,base:.89,tumble:.36,crown:.025,side:[-.29,.168],b:[-.088,-.062],rear:!0}},compact:{pF:5,pR:9,flare:.03,q:3.2,lean:[.12,.06,.03,.08],hoodCrease:[.26,.42,.01],top:[[-.5,.62],[-.49,.665],[-.47,.68],[-.42,.685],[.2,.635],[.3,.6],[.4,.56],[.46,.52],[.49,.48],[.5,.43]],belt:[[-.5,.6],[-.48,.65],[-.44,.665],[-.3,.66],[0,.625],[.2,.59],[.38,.54],[.46,.5],[.49,.46],[.5,.41]],bottom:[[-.5,.26],[-.46,.14],[.44,.13],[.5,.2]],gh:{xC:-.487,xR0:-.445,xR1:.02,xA:.24,roof:1,base:.885,tumble:.38,crown:.035,side:[-.405,.19],b:[-.075,-.05],rear:!0},seams:[.215,-.07,-.3],hood:.25,boot:null,exhaust:{n:1,z:.32},roofSpoiler:!0},sports:{pF:4.5,pR:6,flare:.06,q:3,lean:[.06,.04,.05,.1],valley:!0,top:[[-.5,.54],[-.49,.6],[-.46,.63],[-.4,.64],[-.3,.63],[-.15,.6],[.1,.52],[.25,.48],[.38,.45],[.46,.42],[.49,.38],[.5,.34]],belt:[[-.5,.5],[-.49,.57],[-.46,.6],[-.4,.61],[-.25,.6],[-.1,.57],[.1,.5],[.3,.45],[.45,.4],[.49,.36],[.5,.32]],bottom:[[-.5,.2],[-.46,.1],[.44,.1],[.5,.12]],gh:{xC:-.33,xR0:-.13,xR1:-.02,xA:.2,roof:1,base:.82,tumble:.55,crown:.03,side:[-.27,.15],b:null,rear:!0},seams:[.15,-.19],hood:.22,boot:-.37,exhaust:{n:2,z:.2},wing:!0,skirt:!0},muscle:{pF:8,pR:7,flare:.045,q:3.6,lean:[.04,.05,.03,.06],top:[[-.5,.56],[-.49,.62],[-.47,.655],[-.42,.66],[-.34,.655],[-.1,.64],[.1,.62],[.3,.615],[.44,.6],[.48,.585],[.5,.55]],belt:[[-.5,.54],[-.49,.6],[-.46,.625],[-.35,.63],[-.1,.6],[.1,.58],[.3,.58],[.44,.575],[.48,.56],[.5,.53]],bottom:[[-.5,.22],[-.46,.12],[.44,.12],[.5,.18]],gh:{xC:-.36,xR0:-.17,xR1:-.06,xA:.09,roof:1,base:.86,tumble:.42,crown:.025,side:[-.27,.06],b:null,rear:!0},seams:[.085,-.225],hood:.09,boot:-.37,exhaust:{n:2,z:.36},scoop:!0,ducktail:!0},sunchaser:{pF:6,pR:6,flare:.055,q:3.2,lean:[.08,.05,.06,.08],face:"muscleOld",top:[[-.5,.56],[-.49,.62],[-.47,.645],[-.42,.65],[-.3,.645],[-.1,.63],[.1,.6],[.3,.58],[.44,.55],[.48,.52],[.5,.47]],belt:[[-.5,.53],[-.49,.59],[-.46,.615],[-.35,.62],[-.1,.6],[.1,.57],[.3,.555],[.44,.53],[.48,.5],[.5,.45]],bottom:[[-.5,.2],[-.46,.11],[.44,.11],[.5,.16]],gh:{xC:-.3,xR0:-.24,xR1:-.15,xA:-.02,roof:.9,base:.84,tumble:.5,crown:.02,side:[-.27,-.04],b:null,rear:!0},seams:[-.02,-.26],hood:-.01,boot:-.38,exhaust:{n:2,z:.34},ducktail:!0,humps:!0},ghostwake:{pF:3.8,pR:3.4,flare:.07,q:2.8,lean:[.05,.03,.06,.05],valley:!0,top:[[-.5,.42],[-.47,.5],[-.4,.55],[-.25,.58],[-.1,.56],[.1,.48],[.3,.42],[.45,.36],[.5,.3]],belt:[[-.5,.38],[-.47,.46],[-.4,.52],[-.25,.55],[-.1,.52],[.1,.45],[.3,.4],[.45,.34],[.5,.28]],bottom:[[-.5,.18],[-.45,.1],[.44,.1],[.5,.12]],gh:{xC:-.31,xR0:-.12,xR1:0,xA:.24,roof:.98,base:.72,tumble:.7,crown:.06,side:[-.23,.2],b:null,rear:!0},seams:[.2,-.17],hood:.27,boot:null,exhaust:{n:2,z:.14},skirt:!0,fins:!0},pickup:{pF:9,pR:14,flare:.04,q:4.5,lean:[.06,.08,0,.04],top:[[-.5,.6],[-.495,.615],[-.48,.62],[-.1,.62],[.1,.612],[.3,.6],[.44,.585],[.48,.57],[.5,.54]],belt:[[-.5,.58],[-.495,.6],[-.48,.605],[-.1,.6],[.1,.59],[.3,.58],[.44,.565],[.48,.55],[.5,.52]],bottom:[[-.5,.26],[-.47,.2],[.44,.2],[.5,.25]],bed:[-.478,-.2],floor:.45,gh:{xC:-.194,xR0:-.186,xR1:.07,xA:.2,roof:1,base:.9,tumble:.2,crown:.02,side:[-.18,.15],b:[-.015,.005],rear:!0},seams:[.165,-.005,-.185],hood:.19,boot:null,exhaust:{n:1,z:.5},skirt:!0},tidewinder:{pF:9,pR:12,flare:.05,q:4.5,lean:[.06,.08,.02,.05],face:"pickupOld",top:[[-.5,.6],[-.495,.615],[-.48,.62],[-.1,.62],[.1,.612],[.3,.6],[.44,.585],[.48,.57],[.5,.54]],belt:[[-.5,.58],[-.495,.6],[-.48,.605],[-.1,.6],[.1,.59],[.3,.58],[.44,.565],[.48,.55],[.5,.52]],bottom:[[-.5,.27],[-.47,.21],[.44,.21],[.5,.26]],gh:{xC:-.49,xR0:-.482,xR1:.06,xA:.19,roof:1,base:.92,tumble:.14,crown:.02,side:[-.18,.14],b:[-.02,0],rear:!0,rearSide:[-.46,-.2]},seams:[.16,-.01,-.19],hood:.18,boot:null,exhaust:{n:1,z:.5},skirt:!0,rack:!0,spare:!0},van:{pF:5,pR:14,flare:.015,q:5,lean:[.1,.05,0,.03],top:[[-.5,.47],[-.495,.49],[.25,.49],[.32,.47],[.4,.42],[.46,.37],[.49,.33],[.5,.3]],belt:[[-.5,.45],[-.495,.47],[.25,.47],[.32,.45],[.4,.4],[.46,.35],[.49,.31],[.5,.28]],bottom:[[-.5,.17],[-.47,.14],[.44,.13],[.5,.18]],gh:{xC:-.497,xR0:-.49,xR1:.17,xA:.34,roof:1,base:.94,tumble:.1,crown:.02,side:[.12,.31],b:null,rear:!0,rearSide:[-.46,-.3]},seams:[.15,.1,-.2],hood:.355,boot:null,exhaust:{n:1,z:.5},cargo:!0},truck:{range:[.2,.5],pF:12,pR:14,flare:.02,q:5,lean:[.06,.03,0,0],top:[[.2,.47],[.45,.47],[.48,.455],[.5,.42]],belt:[[.2,.45],[.45,.45],[.48,.44],[.5,.4]],bottom:[[.2,.22],[.5,.22]],gh:{xC:.207,xR0:.213,xR1:.44,xA:.487,roof:.88,base:.95,tumble:.06,crown:.02,side:[.36,.445],b:null,rear:!1},seams:[.36,.265],hood:null,boot:null,exhaust:null}};Ut.hatch=Ut.compact;Ut.coupe=Ut.sports;Ut.truckOld=Ut.truck;Ut.vanOld=Ut.van;var ye={sedan:{pts:[[0,.86],[.07,.925],[.16,.956,1],[.47,.99],[.76,1,1]],top:[.885,.5]},compact:{pts:[[0,.85],[.08,.92],[.18,.955,1],[.46,.993],[.72,1,1]],top:[.87,.52]},suv:{pts:[[0,.88],[.06,.94],[.2,.968,1],[.5,.993],[.8,1,1]],top:[.905,.48]},truck:{pts:[[0,.9],[.06,.95],[.15,.975,1],[.5,.996],[.84,1,1]],top:[.93,.45]},muscle:{pts:[[0,.84],[.08,.915],[.2,.955,1],[.5,.993],[.74,1,1]],top:[.875,.52]},sports:{pts:[[0,.84],[.1,.9],[.24,.94,1],[.48,.985],[.7,1,1]],top:[.86,.55]}},Mt={suv:{fleet:!0,section:ye.suv,span:[-.5,.4776],flare:.036,q:4.2,lean:[.03,.07,.02,.05],clad:!0,l1Tips:[0,.6,.9],plan:{f:[[0,0],[.012,.55],[.035,.8],[.09,.92],[.2,.975],[.4,.996],[.6,1]],r:[[0,0],[.008,.6],[.03,.84],[.08,.94],[.18,.98],[.35,1]]},top:[[-.5,.62],[-.496,.645],[-.488,.658],[-.45,.664],[.1,.668],[.3,.66],[.42,.648],[.455,.637],[.47,.625],[.4776,.6]],belt:[[-.5,.6],[-.496,.628],[-.488,.64],[-.45,.647],[.1,.65],[.3,.643],[.42,.63],[.455,.618],[.47,.606],[.4776,.58]],bottom:[[-.5,.26],[-.475,.19],[.44,.19],[.4776,.25]],gh:{xC:-.493,xR0:-.481,xR1:.065,xA:.21,roof:1,base:.94,tumble:.15,crown:.018,side:[-.225,.183],b:[-.03,-.006],rear:!0,rearSide:[-.462,-.245]},seams:[.19,-.018,-.24],hood:.215,boot:null,exhaust:{n:2,z:.36},steps:!0,rails:!0,bumper:"dark"},crewcab:{fleet:!0,section:ye.truck,span:[-.5,.4864],flare:.036,q:4.4,lean:[.03,.06,0,.03],l1Tips:[0,.6,.9],plan:{f:[[0,0],[.01,.6],[.03,.82],[.08,.93],[.18,.98],[.35,.997],[.5,1]],r:[[0,0],[.006,.7],[.02,.88],[.05,.95],[.12,.985],[.25,1]]},top:[[-.5,.655],[-.497,.668],[-.49,.672],[-.2,.675],[.1,.678],[.3,.672],[.42,.664],[.46,.655],[.475,.645],[.4864,.61]],belt:[[-.5,.635],[-.497,.65],[-.49,.655],[-.2,.658],[.1,.66],[.3,.655],[.42,.646],[.46,.636],[.475,.625],[.4864,.59]],bottom:[[-.5,.27],[-.48,.21],[.44,.21],[.4864,.26]],bed:[-.484,-.218],floor:.44,gh:{xC:-.212,xR0:-.205,xR1:.045,xA:.18,roof:1,base:.94,tumble:.13,crown:.016,side:[-.2,.155],b:[-.03,-.01],rear:!0},seams:[.165,-.02,-.2],hood:.19,boot:null,exhaust:{n:1,z:.42},steps:!0,tailgate:!0,bumper:"chrome"}};Mt.compact={fleet:!0,section:ye.compact,span:[-.485,.482],flare:.036,q:2.9,lean:[.04,.07,.06,.07],hoodCrease:[.24,.43,.008],plan:{f:[[0,0],[.015,.45],[.05,.72],[.12,.87],[.25,.955],[.45,.99],[.7,1]],r:[[0,0],[.01,.55],[.04,.8],[.1,.92],[.22,.97],[.4,.995],[.6,1]]},top:[[-.485,.6],[-.48,.67],[-.472,.7],[-.455,.712],[-.42,.71],[-.3,.695],[.2,.655],[.3,.632],[.4,.605],[.45,.585],[.47,.57],[.482,.54]],belt:[[-.485,.57],[-.478,.64],[-.465,.675],[-.43,.69],[-.3,.682],[0,.66],[.2,.635],[.38,.59],[.45,.565],[.47,.55],[.482,.51]],bottom:[[-.485,.24],[-.455,.14],[.44,.13],[.482,.2]],gh:{xC:-.455,xR0:-.33,xR1:.03,xA:.235,roof:1,drop:.06,base:.88,tumble:.34,crown:.034,side:[-.35,.205],b:[-.075,-.05],posts:[[-.285,-.245]],rear:!0},seams:[.215,-.062,-.28],hood:.24,boot:null,exhaust:{n:1,z:.3},roofSpoiler:!0};var un={fleet:!0,section:ye.sedan,span:[-.5,.4824],flare:.036,q:3.4,lean:[.035,.07,.04,.07],hoodCrease:[.19,.44,.008],plan:{f:[[0,0],[.012,.5],[.04,.76],[.1,.9],[.22,.965],[.42,.993],[.7,1]],r:[[0,0],[.01,.55],[.035,.8],[.09,.92],[.2,.975],[.4,.996],[.6,1]]},top:[[-.5,.6],[-.494,.668],[-.482,.695],[-.46,.702],[-.3,.698],[.15,.672],[.3,.652],[.4,.634],[.45,.62],[.468,.607],[.4824,.57]],belt:[[-.5,.56],[-.492,.64],[-.475,.672],[-.42,.68],[-.3,.678],[0,.667],[.15,.655],[.38,.619],[.45,.6],[.468,.59],[.4824,.55]],bottom:[[-.5,.24],[-.468,.125],[.44,.118],[.4824,.2]],gh:{xC:-.3235,xR0:-.196,xR1:.022,xA:.167,roof:1,base:.9,tumble:.24,crown:.022,side:[-.29,.15],b:[-.072,-.048],posts:[[-.238,-.222]],rear:!0},seams:[.162,-.06,-.212],hood:.19,boot:-.33,exhaust:{n:2,z:.3},chrome:!0},ch={fleet:!0,section:ye.sedan,span:[-.5,.4837],flare:.036,q:2.9,lean:[.04,.07,.05,.08],hoodCrease:[.2,.44,.008],plan:{f:[[0,0],[.015,.45],[.05,.72],[.12,.88],[.25,.962],[.45,.993],[.7,1]],r:[[0,0],[.012,.5],[.04,.76],[.1,.9],[.22,.968],[.4,.995],[.6,1]]},top:[[-.5,.6],[-.493,.665],[-.478,.69],[-.45,.697],[-.36,.693],[.17,.66],[.3,.637],[.4,.612],[.45,.596],[.47,.583],[.4837,.55]],belt:[[-.5,.56],[-.49,.63],[-.47,.664],[-.42,.675],[-.3,.672],[0,.656],[.17,.638],[.38,.598],[.45,.582],[.47,.57],[.4837,.53]],bottom:[[-.5,.22],[-.468,.125],[.44,.118],[.4837,.19]],gh:{xC:-.345,xR0:-.19,xR1:.008,xA:.174,roof:1,base:.88,tumble:.33,crown:.03,side:[-.325,.157],b:[-.074,-.05],rear:!0},seams:[.168,-.062,-.22],hood:.195,boot:-.37,exhaust:{n:2,z:.31}};Mt.midsize=ch;var qr=(r,t)=>r.map(([e,n])=>[e>.3?.3+(e-.3)*(t-.3)/(.4824-.3):e,n]);Mt.sedan={...un,span:[-.5,.4765],top:qr(un.top,.4765),belt:qr(un.belt,.4765),bottom:qr(un.bottom,.4765),lean:[.045,.075,.04,.07],hoodCrease:[.215,.435,.008],gh:{xC:-.345,xR0:-.212,xR1:.028,xA:.203,roof:1,base:.9,tumble:.34,crown:.024,side:[-.312,.183],b:[-.062,-.038],posts:[[-.262,-.246]],rear:!0},seams:[.196,-.05,-.238],hood:.212,boot:-.352};Mt.police={...un,pF:8.5,pR:10,lean:[.1,.07,.05,.08],lip:!1,pushBar:!0,livery:"police",chrome:!1};Mt.taxi={...un,chrome:!1,sign:"taxi",livery:"taxi"};Mt.crossover={fleet:!0,section:ye.suv,pF:6.5,pR:7.5,flare:.036,q:3.2,lean:[.13,.1,.1,.08],top:[[-.5,.6],[-.494,.64],[-.48,.66],[-.42,.668],[.12,.655],[.3,.638],[.42,.615],[.47,.594],[.49,.568],[.5,.52]],belt:[[-.5,.58],[-.494,.622],[-.48,.642],[-.3,.65],[.12,.636],[.3,.618],[.42,.595],[.47,.574],[.49,.548],[.5,.5]],bottom:[[-.5,.29],[-.47,.2],[.44,.19],[.5,.26]],gh:{xC:-.48,xR0:-.375,xR1:.03,xA:.222,roof:1,base:.91,tumble:.28,crown:.026,side:[-.27,.2],b:[-.04,-.016],rear:!0,rearSide:[-.425,-.3]},seams:[.2,-.028,-.24],hood:.235,boot:null,exhaust:{n:2,z:.33},rails:!0};Mt.muscle={fleet:!0,section:ye.muscle,flare:.05,q:3.2,lean:[.025,.06,.03,.06],dome:!0,plan:{f:[[0,0],[.01,.5],[.035,.78],[.09,.91],[.2,.97],[.4,.995],[.6,1]],r:[[0,0],[.008,.6],[.03,.84],[.08,.94],[.18,.98],[.35,1]]},top:[[-.5,.62],[-.495,.69],[-.485,.72],[-.47,.727],[-.44,.722],[-.4,.716],[-.1,.7],[.12,.69],[.3,.68],[.42,.663],[.46,.65],[.48,.638],[.5,.6]],belt:[[-.5,.58],[-.494,.65],[-.48,.69],[-.44,.705],[-.3,.7],[-.15,.69],[0,.675],[.12,.668],[.3,.66],[.42,.646],[.46,.636],[.48,.622],[.5,.58]],bottom:[[-.5,.23],[-.465,.12],[.44,.11],[.5,.2]],gh:{xC:-.44,xR0:-.15,xR1:-.045,xA:.115,roof:1,base:.86,tumble:.38,crown:.03,side:[-.3,.095],b:null,rear:!0},seams:[.11,-.2],hood:.135,boot:-.452,exhaust:{n:2,z:.34}};Mt.sports={fleet:!0,section:ye.sports,flare:.05,q:2.6,crownDrop:0,lean:[.06,.05,.04,.07],plan:{f:[[0,0],[.02,.4],[.07,.66],[.16,.82],[.32,.93],[.55,.985],[.85,1]],r:[[0,0],[.01,.55],[.04,.8],[.1,.92],[.22,.975],[.4,.997],[.6,1]]},top:[[-.5,.6],[-.495,.7],[-.485,.75],[-.46,.765],[-.4,.77],[-.3,.76],[-.15,.725],[0,.7],[.15,.672],[.25,.65],[.35,.612],[.42,.57],[.46,.53],[.48,.5],[.5,.44]],belt:[[-.5,.56],[-.494,.66],[-.48,.715],[-.45,.735],[-.3,.735],[-.18,.71],[-.1,.67],[0,.655],[.1,.64],[.2,.62],[.3,.6],[.4,.555],[.46,.5],[.485,.465],[.5,.4]],bottom:[[-.5,.2],[-.46,.09],[.44,.09],[.5,.14]],gh:{xC:-.24,xR0:0,xR1:.075,xA:.29,roof:1,base:.8,tumble:.62,crown:.04,side:[-.2,.26],b:null,rear:!0,louver:!0},seams:[.24,-.14],hood:.29,boot:-.4,exhaust:{n:2,z:.16},skirt:!0,lip:!0,dashBack:.015,eyeDrop:.19};Mt.convertible={fleet:!0,section:ye.sedan,span:[-.5,.4838],flare:.036,q:3,lean:[.035,.07,.05,.07],hoodCrease:[.2,.43,.008],plan:{f:[[0,0],[.015,.45],[.05,.72],[.12,.88],[.25,.962],[.45,.993],[.7,1]],r:[[0,0],[.012,.5],[.04,.76],[.1,.9],[.22,.968],[.4,.995],[.6,1]]},top:[[-.5,.6],[-.493,.665],[-.478,.7],[-.45,.71],[-.3,.71],[-.2,.705],[.17,.672],[.3,.652],[.4,.628],[.45,.61],[.47,.595],[.4838,.56]],belt:[[-.5,.56],[-.49,.64],[-.468,.675],[-.4,.69],[-.2,.685],[0,.668],[.17,.652],[.38,.615],[.45,.59],[.47,.575],[.4838,.54]],bottom:[[-.5,.22],[-.468,.125],[.44,.118],[.4838,.19]],gh:{xC:-.255,xR0:-.235,xR1:.035,xA:.165,roof:.93,base:.88,tumble:.3,crown:.012,side:null,b:null,rear:!1},open:!0,bed:[-.252,.12],floor:.36,eyeDrop:.17,seams:[.13,-.17],hood:.19,boot:-.3,exhaust:{n:2,z:.3}};Mt.minivan={fleet:!0,pF:6,pR:11,flare:.028,q:3.5,lean:[.14,.1,.04,.07],top:[[-.5,.56],[-.494,.6],[-.48,.615],[-.4,.62],[.15,.6],[.28,.575],[.4,.548],[.46,.524],[.49,.496],[.5,.45]],belt:[[-.5,.54],[-.494,.585],[-.48,.6],[-.3,.605],[.15,.585],[.28,.555],[.4,.528],[.46,.504],[.49,.476],[.5,.43]],bottom:[[-.5,.2],[-.47,.12],[.44,.11],[.5,.18]],gh:{xC:-.492,xR0:-.481,xR1:.09,xA:.255,roof:1,base:.93,tumble:.17,crown:.02,side:[-.43,.23],posts:[[.035,.058],[-.205,-.183]],rear:!0},seams:[.235,.035,-.205],hood:.26,boot:null,exhaust:{n:1,z:.3},slider:!0,eyeDrop:.3};Mt.van={fleet:!0,flare:.036,q:4,lean:[.06,.08,.02,.04],cargo:!0,ghK:.985,plan:{f:[[0,0],[.015,.45],[.05,.72],[.12,.87],[.25,.95],[.45,.99],[.7,1]],r:[[0,0],[.006,.75],[.02,.9],[.05,.96],[.12,.99],[.25,1]]},top:[[-.5,.5],[-.496,.53],[-.485,.545],[-.3,.556],[.2,.56],[.3,.556],[.4,.546],[.46,.53],[.49,.508],[.5,.47]],belt:[[-.5,.48],[-.496,.515],[-.485,.53],[-.3,.538],[.2,.54],[.3,.536],[.4,.526],[.46,.51],[.49,.488],[.5,.45]],bottom:[[-.5,.17],[-.47,.12],[.44,.12],[.5,.18]],gh:{xC:-.497,xR0:-.49,xR1:.12,xA:.285,roof:1,base:.96,tumble:.1,crown:.014,side:[.15,.27],b:null,rear:!1},seams:[.27,.15,-.1],hood:.29,boot:null,exhaust:{n:1,z:.35},eyeDrop:.44,bumper:"dark"};Mt.truck={fleet:!0,heavy:!0,range:[.134,.5],pF:10,pR:14,flare:.02,q:5,lean:[.08,.07,0,0],top:[[.134,.48],[.29,.48],[.36,.476],[.43,.466],[.47,.454],[.49,.436],[.5,.41]],belt:[[.134,.46],[.29,.46],[.36,.456],[.43,.446],[.47,.434],[.49,.416],[.5,.39]],bottom:[[.134,.2],[.5,.19]],gh:{xC:.138,xR0:.145,xR1:.218,xA:.263,roof:.78,base:.95,tumble:.05,crown:.012,rail:.2,hdr:.16,side:[.158,.245],b:null,rear:!0},seams:[.249,.147],hood:.272,boot:null,exhaust:null,box:{x0:-.5,x1:.124,y0:1.02,y1:1},eyeDrop:.45,bumper:"chrome"};Mt.semi={fleet:!0,heavy:!0,range:[-.112,.5],pF:12,pR:14,flare:.02,q:5.5,lean:[.05,.06,0,0],top:[[-.112,.6],[.15,.6],[.25,.598],[.35,.594],[.42,.586],[.46,.576],[.485,.562],[.497,.542],[.5,.515]],belt:[[-.112,.58],[.15,.58],[.25,.576],[.35,.57],[.42,.562],[.46,.552],[.485,.538],[.497,.518],[.5,.49]],bottom:[[-.112,.2],[.5,.19]],gh:{xC:-.106,xR0:-.1,xR1:.138,xA:.2,roof:.93,base:.95,tumble:.05,crown:.012,rail:.24,hdr:.2,side:[-.08,.14],b:null,rear:!0},seams:[.145,-.07],hood:.205,boot:null,exhaust:null,frame:!0,eyeDrop:.42};Mt.schoolbus={fleet:!0,heavy:!0,bus:"school",pF:16,pR:18,flare:.008,q:6,lean:[.07,.06,.05,.05],top:[[-.5,.48],[-.497,.5],[-.49,.505],[.44,.505],[.47,.48],[.485,.445],[.495,.425],[.5,.39]],belt:[[-.5,.47],[-.497,.49],[-.49,.495],[.44,.495],[.47,.47],[.485,.435],[.495,.415],[.5,.38]],bottom:[[-.5,.15],[-.49,.13],[.48,.13],[.5,.15]],gh:{xC:-.4975,xR0:-.493,xR1:.489,xA:.4945,roof:.985,base:1.03,tumble:.035,crown:.03,rail:.52,hdr:.42,side:[-.455,.462],posts:"school",rear:!1},seams:[],hood:null,boot:null,exhaust:{n:1,z:.4},eyeDrop:.95,rows:.82};Mt.citybus={fleet:!0,heavy:!0,bus:"city",pF:14,pR:18,flare:.006,q:6,lean:[.08,.06,.05,.05],top:[[-.5,.37],[-.497,.385],[-.49,.39],[.45,.39],[.475,.37],[.488,.33],[.496,.3],[.5,.26]],belt:[[-.5,.36],[-.497,.375],[-.49,.38],[.45,.38],[.475,.36],[.488,.32],[.496,.29],[.5,.25]],bottom:[[-.5,.12],[-.49,.095],[.48,.095],[.5,.12]],gh:{xC:-.4975,xR0:-.493,xR1:.4895,xA:.4945,roof:.93,base:1.03,tumble:.03,crown:.022,rail:.42,hdr:.36,side:[-.4,.47],posts:"city",rear:!1},seams:[],hood:null,boot:null,exhaust:null,eyeDrop:.78,rows:.9};Mt.pickup={...Mt.crewcab,bed:[-.484,-.104],gh:{xC:-.096,xR0:-.089,xR1:.062,xA:.198,roof:1,base:.94,tumble:.13,crown:.016,side:[-.085,.17],b:null,rear:!0},seams:[.17,-.085],hood:.208};Object.assign(Mt,go(Mt));for(let[r,t]of Object.entries(xe)){let e=Mt[{sports:"vesper",muscle:"outlaw",suv:"suv"}[t.base]]||Mt[t.base]||Ut[t.base],n={sports:{xA:.213,roof:.97},muscle:{xA:.133,xR0:-.141,xC:-.33,roof:.97},suv:{xA:.228,xR0:-.4615,xC:-.463,roof:.97}}[t.base]||{},i=t.base==="sports"?e.top.map(([s,o])=>[s,o+Math.max(0,s)*.16]):e.top;Mt[r]={...e,top:i,eyeDrop:t.base==="muscle"?.19:e.eyeDrop,gh:{...e.gh,...n}}}Object.assign(Ut,Mt);var F1=Object.freeze({basic:["hatch","midsize","taxi","pickup","van"],luxury:["large","suv","convertible"],sport:["coupe","supercar"]}),uh=Object.freeze({compact:"hatch",midsize:"midsize",taxi:"taxi",pickup:"pickup",crewcab:"pickup",van:"van",minivan:"van",sedan:"large",police:"large",nightheron:"large",suv:"suv",crossover:"suv",tidewinder:"suv",convertible:"convertible",vesper:"supercar",outlaw:"coupe",solstice:"convertible",muscle:"coupe",sunchaser:"coupe",sports:"supercar",ghostwake:"supercar"});function jr(r){return uh[xe[r.id]?.base||r.id]||"heavy"}var z1=["compact","midsize","sedan","police","taxi","crossover","suv","crewcab","muscle","sports","convertible","minivan","van","truck","semi","schoolbus","citybus","pickup","vesper","outlaw","solstice",...Object.keys(xe)];function Di(r){return!!(r&&Mt[r.id])}function kn(r){return Ut[r.id]||Ut[r.body==="truck"||r.body==="van"?r.body+"Old":r.body]||Ut.sedan}function hh(r){let t=kn(r);for(let e in Ut)if(Ut[e]===t)return e;return"sedan"}function fh(r){return Mt[r.id]?.tire?Mt[r.id].tire:r.model==="swat"?.38:r.id==="truck"||r.id==="semi"||r.body==="bus"?.32:r.body==="truck"?.4:r.id==="sports"?.3:r.id==="van"||r.id==="minivan"||r.id==="crossover"?.26:r.id==="suv"||r.id==="crewcab"?.29:r.id==="sports"||r.id==="ghostwake"||r.id==="muscle"?.3:r.body==="pickup"||r.body==="van"?.28:.25}function Xt(r){let t=r.wheelRadius||.33,e=fh(r),n=r.wheelBase/2,i=Ut[r.id],s=r.width/2-e/2+(i&&i.fleet&&!i.heavy?.01:-.03);return{wr:t,tw:e,ax:n,az:s}}function zo(r){let t=kn(r),e=r.length,n=r.width,i=r.height,s=n/2,{wr:o,ax:a,az:u,tw:l}=Xt(r),c=t.range||t.span||[-.5,.5],h=c[0]*e,f=c[1]*e,d=(h+f)/2,x=f-d,g=d-h,p=Ne(t.top),m=Ne(t.bottom),M=t.belt?Ne(t.belt):null,_=o*1.04+.025,b=[a,-a].filter(U=>U-_>h+.05&&U+_<f-.05),S=t.bed?[t.bed[0]*e,t.bed[1]*e]:null,E=t.plan?Ne(t.plan.f):null,I=t.plan?Ne(t.plan.r):null,R=E?U=>s*Math.max(0,Math.min(1,U>=d?E(f-U):I(U-h))):U=>{let j=U>=d?(U-d)/x:(d-U)/g,lt=U>=d?t.pF:t.pR;return s*Math.pow(Math.max(0,1-Math.pow(Math.min(1,j),lt)),1/lt)},v=U=>{let j=0;for(let lt of b){let rt=(U-lt)/(_*(t.fleet&&!t.heavy?2:1.6));Math.abs(rt)<1&&(j+=t.flare*n*(1-rt*rt)*(1-rt*rt))}return j?j*(R(U)/s):0},w=U=>R(U)+v(U),T=(t.drop||.07)*i,P=o+_,A=U=>{let j=0;for(let lt of b){let rt=Math.abs(U-lt)/(_*1.7);if(rt<1){let Pt=Math.max(0,(rt-.3)/.7),he=1-Pt*Pt*(3-2*Pt);j=Math.max(j,(P+.05)*he)}}return j},C=t.fleet&&S&&!t.open?.035:0,L=C?U=>U<S[1]+.011?C:0:()=>0,O=C?U=>p(U/e)*i-L(U):U=>p(U/e)*i,z=M?U=>M(U/e)*i-L(U):U=>p(U/e)*i-T*Math.min(1,.4+.6*Math.min(1,w(U)/(s*.5))),B=t.gh,N=t.fleet&&!t.heavy&&!t.open&&!t.valley&&B?(t.crownDrop==null?.024:t.crownDrop)*i:0,G=(U,j,lt)=>{let rt=Math.max(0,Math.min(1,(lt-U)/(j-U)));return rt*rt*(3-2*rt)},V=N?U=>N*Math.max(G(B.xA*e+.02,B.xA*e+.5,U)*(1-G(f-.5,f-.1,U)),t.boot!=null?G(B.xC*e-.02,B.xC*e-.4,U)*(1-G(h+.45,h+.1,U)):0):()=>0,q=U=>{let j=0;for(let lt of b){let rt=Math.abs(U-lt)/_;if(rt<1){let Pt=Math.max(0,(rt-.25)/.75);j=Math.max(j,(1-Pt*Pt)*(1-Pt*Pt))}}return j},Y=t.fleet?U=>{let j=z(U)-V(U),lt=q(U);return lt>0?j+Math.max(0,P+.05-j)*lt:j}:U=>Math.max(z(U),A(U)),F=M?t.valley?U=>Math.max(p(U/e)*i,z(U)+.012,Y(U)-.2):U=>Math.max(O(U),Y(U)+.012):U=>Math.max(p(U/e)*i,Y(U)-.1),W=U=>{let j=m(U/e)*i;for(let lt of b){let rt=U-lt;Math.abs(rt)<=_&&(j=Math.max(j,o+Math.sqrt(Math.max(0,_*_-rt*rt))))}return Math.min(j,Y(U)-.06)},tt=E?(U,j)=>{if(U<=0)return j?f:h;let lt=j?E:I,rt=0,Pt=j?x:g;for(let qe=0;qe<40;qe++){let Xe=(rt+Pt)/2;lt(Xe)<U?rt=Xe:Pt=Xe}let he=(rt+Pt)/2;return j?f-he:h+he}:(U,j)=>{let lt=j?t.pF:t.pR,rt=Math.pow(Math.max(0,1-Math.pow(U,lt)),1/lt);return j?d+x*rt:d-g*rt},at=t.q||2.6,nt=!!(t.fleet&&!t.heavy),ht=nt?Math.max(.9,.95*t.gh.base/.975):t.belt?.95:.985,Rt=nt?(t.ghK||.95)/ht:1,ft=nt?t.section||ce.fleetCar:null,yt=nt?[...ft.pts.map(([U,j])=>[U,j]),[ft.top[0],ht+(1-ht)*ft.top[1]],[1,ht]]:null,H=nt?ft.pts.map((U,j)=>U[2]?j:-1).filter(U=>U>=0):null,Z=nt&&ft.barrel||0,$=nt?ce.midCar.map(([U,j],lt,rt)=>[U,lt===rt.length-1?ht:lt===rt.length-2?ht+(1-ht)*.62:j]):null,Q=nt?ce.farCar.map(([U,j],lt,rt)=>[U,lt===rt.length-1?ht+.01:j]):null,it=t.fleet&&!t.heavy?dh:0,mt=U=>(w(U)-it*v(U))*ht,jt=t.lean,qi=.6,pa=jt?[[f,W(f-.06),F(f-.08),jt[0],jt[1]],[h,W(h+.06),F(h+.08),jt[2],jt[3]]]:[],Xn=(U,j,lt)=>{let rt=Math.max(0,Math.min(1,(lt-U)/(j-U)));return rt*rt*(3-2*rt)},ma=jt?(U,j)=>{for(let[lt,rt,Pt,he,qe]of pa){let Xe=Xn(qi,0,Math.abs(lt-U));if(Xe<=0)continue;let gs=(j-rt)/Math.max(.1,Pt-rt);return(he*Math.pow(Xn(.45,1,gs),1.6)+qe*Xn(.35,0,gs))*Xe}return 0}:()=>0,ms=U=>Math.min(m(U/e)*i,Y(U)-.06),Xi=nt&&H.length>1?H[H.length-1]:-1,ve=[];if(Xi>=0){let U=yt[Xi][0];for(let j of b){let lt=0;for(let rt=-4;rt<=4;rt++){let Pt=j+rt/4*_,he=ms(Pt),qe=Y(Pt);lt=Math.max(lt,(o+_+.035-he)/Math.max(.1,qe-he))}ve.push(j,lt<=U?0:lt<=.88?lt-U:-1)}}let ga=U=>{let j=0;for(let lt=0;lt<ve.length;lt+=2){if(ve[lt+1]<=0)continue;let rt=(Math.abs(U-ve[lt])-_*.9)/.5;j=Math.max(j,ve[lt+1]*(1-Xn(0,1,rt)))}return j},xa=U=>{for(let j=0;j<ve.length;j+=2)if(ve[j+1]<0&&Math.abs(U-ve[j])<_+.5)return!0;return!1};return{S:t,L:e,W:n,H:i,hw:s,wr:o,R:_,face:u+l/2,wheels:b,x0:h,x1:f,mid:d,planW:w,flareAt:v,blister:it,deckW:mt,top:F,yc:Y,bottom:W,sill:ms,tipX:tt,bed:S,q:at,shoulder:ht,ghK:Rt,car:nt,carSide:yt,carCrease:H,cHi:Xi,charLift:ga,charDive:xa,barrel:Z,carMid:$,carFar:Q,lean:ma,cache:new Map,inBed:U=>S&&U>S[0]&&U<S[1]}}var ce={near:[[0,.905],[.06,.952],[.2,.986],[.44,1],[.52,1],[.56,.988],[.78,.972],[1,.95]],fleet:[[0,.905],[.07,.955],[.24,.99],[.5,1],[.55,.988],[.78,.972],[1,.95]],mid:[[0,.93],[.15,.982],[.5,1],[.56,.988],[1,.95]],far:[[0,.95],[.48,1],[1,.96]],fleetCar:{pts:[[0,.86],[.07,.925],[.16,.956,1],[.47,.99],[.76,1,1]],top:[.885,.5]},midCar:[[0,.87],[.13,.96],[.38,1],[.84,.962],[1,.9]],farCar:[[0,.9],[.4,1],[1,.91]],oldNear:[[0,.92],[.07,.96],[.18,.985],[.36,.997],[.54,1],[.7,.998],[.735,.986],[.86,.988],[1,.972]],oldFar:[[0,.96],[1,.985]]};function $r(r,t){return r.car?t===0?r.carSide:t===1?r.carMid:r.carFar:r.S.belt?t===0?r.S.fleet?ce.fleet:ce.near:t===1?ce.mid:ce.far:t===0?ce.oldNear:t===1?ce.mid:ce.oldFar}var At=0,qt=1,He=2,dh=.8,So=.12,ph=.1,Oo=.17,mh=.014;function gh(r,t,e,n,i){let s=0;for(let l of r.wheels){let c=Math.abs(t-l),h=(e>r.wr?Math.hypot(c,e-r.wr):c)-r.R,f=Math.max(0,h)/Oo;f<1&&(s=Math.max(s,1-f*f*(3-2*f)))}if(!s)return n;let o=r.sill(t),a=Math.min(.95,Math.max(.72,(r.wr+r.R-o)/Math.max(.1,r.yc(t)-o))),u=Math.max(0,Math.min(1,(i-a)/(1-a)));return n+Math.max(0,r.face+mh-n)*s*(1-u*u*(3-2*u))}function xh(r,t,e=-1){let n=r.planW(t),i=r.yc(t),s=r.sill(t),o=r.blister*r.flareAt(t),a=r.carSide,u=r.cHi>=0?r.charLift(t):0;if(u>0){a=a.map(f=>f.slice()),a[r.cHi][0]+=u;let h=a[r.cHi+1];h[0]=Math.max(h[0],Math.min(.95,a[r.cHi][0]+.045))}let l=(h,f)=>{let d=o?Math.max(0,Math.min(1,(h-.5)/.5)):0;return gh(r,t,s+(i-s)*h,(n-o*d*d*(3-2*d))*f,h)},c=[];for(let[h,f]of a)c.push([l(h,f),s+(i-s)*h]);if(e>c[0][1]+1e-6){let h=Math.min(1,(e-s)/Math.max(1e-6,i-s)),f=a[a.length-1][1];for(let x=1;x<a.length;x++)if(h<=a[x][0]){let g=(h-a[x-1][0])/Math.max(1e-6,a[x][0]-a[x-1][0]);f=a[x-1][1]+(a[x][1]-a[x-1][1])*g;break}let d=l(h,f);for(let x of c)x[1]<e&&(x[0]=d,x[1]=e)}return c}function Bn(r,t,e,n=0,i=!1){let s=r.planW(t),o=r.top(t),a=r.yc(t),u=r.bottom(t),l=[],c=$r(r,e),h=n===1?.006:0,f=r.blister?r.blister*r.flareAt(t):0,d=e===qt&&r.S.fleet?r.sill(t):null,x=e===At&&r.car;if(x){let b=xh(r,t,i?-1:u);for(let S of b)l.push(S)}for(let[b,S]of x?[]:c){let E=b,I=S,R=u;if(d!=null&&u>d+1e-6){R=d;let w=(u-d)/Math.max(1e-6,a-d);if(E<w){E=w,I=c[c.length-1][1];for(let T=1;T<c.length;T++)if(w<=c[T][0]){let P=(w-c[T-1][0])/Math.max(1e-6,c[T][0]-c[T-1][0]);I=c[T-1][1]+(c[T][1]-c[T-1][1])*P;break}}}let v=f?Math.max(0,Math.min(1,(E-.5)/.5)):0;l.push([(s-f*v*v*(3-2*v))*I-(E>.03&&E<.99?h:0),R+(a-R)*E])}let g=r.deckW(t),p=e===At?hn&&!r.bed?10:r.S.fleet?5:r.S.belt?6:8:e===qt?3:2;if(r.inBed(t)){let b=r.S.floor*r.H,S=Math.max(.01,g-.07);if(e===At){let E=Math.max(.005,g-.1);p===5?l.push([g*.975,o],[S,o],[S,b+.04],[E,b],[0,b]):p===6?l.push([g*.975,o],[S,o],[S,b+.04],[E,b],[E*.5,b],[0,b]):l.push([g*.975,o],[S,o],[S,(o+b)/2],[S,b+.04],[E,b],[E*.6,b],[E*.25,b],[0,b])}else l.push([g*.975,o],[g*.5,o-.05],[0,o-.06]);return l}let m=r.q,M=n===2?.006:0,_=e===At&&r.S.hoodCrease&&t>r.S.hoodCrease[0]*r.L&&t<r.S.hoodCrease[1]*r.L?r.S.hoodCrease[2]:0;for(let b=1;b<=p;b++){let S=b/p*Math.PI/2;l.push([g*me(Math.cos(S),2/m),a+(o-a)*me(Math.sin(S),2/m)-(b>1?M:0)+(b===p-2?_:0)])}return l[l.length-1][0]=0,l}function se(r,t,e){let n=r.deckW(t),i=r.top(t),s=r.yc(t),o=Math.min(1,Math.abs(e)/Math.max(n,1e-4));return s+(i-s)*Math.pow(Math.max(0,1-Math.pow(o,r.q)),1/r.q)}function Ci(r,t){let e=r.length,n=[];for(let i=0;i<=2*(e-1);i++)if(i<=e-1)n.push([t,r[i][1],r[i][0]]);else{let s=r[2*(e-1)-i];n.push([t,s[1],-s[0]])}return n}function Ge(r,t){return r<t-1?r:2*(t-1)-r-1}function _h(r,t,e){let n=[],i=t===At,s=i&&r.S.fleet,o=s&&r.car,a=o?[0,.25,.45,.6,.72,.82,.89,.94,.975,.993]:s?[0,.3,.5,.68,.8,.88,.93,.985]:i?[0,.22,.42,.6,.74,.85,.93,.975,.995]:t===qt?r.S.l1Tips||(r.car?[0,.55,.85,.96]:[0,.5,.8,.95]):[0,.45,.75,.93];for(let d of a)n.push(r.tipX(d,!0),r.tipX(d,!1));let u=i&&hn?.2:o?.6:s?Math.max(.5,r.L/16):i?.3:Math.max(t===qt&&r.S.fleet?.78:.6,r.L/10),l=Math.max(2,Math.ceil((r.x1-r.x0)/u));for(let d=1;d<l;d++)n.push(r.x0+(r.x1-r.x0)*d/l);let c=i&&hn?20:o?10:s?6:i?8:t===qt&&r.S.fleet?6:4;for(let d of r.wheels){i&&n.push(d+r.R+.004,d+r.R-.002,d-r.R+.002,d-r.R-.004);let x=t===qt&&r.S.fleet?r.R+.004:r.R;for(let g=i?1:0;g<(i?c:c+1);g++)n.push(d+(g===0||g===c?x:r.R)*Math.cos(g/c*Math.PI))}if(i&&!o){let d=r.S,x=r.L;for(let g of d.seams||[])n.push(g*x,g*x+.012),e&&(e.set(Math.round((g*x+.006)*1e4),1),n.push(g*x+.006));for(let g of[d.hood,d.boot]){if(g==null)continue;let p=g===d.boot?g*x-.012:g*x;n.push(p,p+.012),e&&d.belt&&(e.set(Math.round((p+.006)*1e4),2),n.push(p+.006))}}i&&(r.bed&&n.push(r.bed[0],r.bed[0]-.006,r.bed[1],r.bed[1]+(r.S.open?.006:.022)),r.bed&&o&&!r.S.open&&n.push(r.bed[0]+.02,r.bed[1]-.02));let h=n.filter(d=>d>=r.x0-1e-6&&d<=r.x1+1e-6),f=wi(h,.0012);return f[0]=r.tipX(0,!1),f[f.length-1]=r.tipX(0,!0),f}function Uo(r){let t=r.S.gh,e=r.L,n=t.xC*e,i=t.xR0*e,s=t.xR1*e,o=t.xA*e,a=t.crown*r.H,u=t.roof*r.H-a,l=p=>r.deckW(p)*t.base*r.ghK,c=p=>Math.min(se(r,p,l(p)),r.top(p))-.03,h=c(o),f=c(n),d=(t.drop||0)*r.H,x=Ne([[n,f],[n+(i-n)*.5,f+(u-d-f)*.62],[i,u-.012-d],[(i+s)/2,u-d*.3],[s,u-(r.S.heavy&&!r.S.bus?.035:.01)],[s+(o-s)*.5,h+(u-h)*.55],[o,h]]),g=s;if(t.hdr){let p=s,m=o;for(let M=0;M<30;M++){let _=(p+m)/2;x(_)>u-t.hdr?p=_:m=_}g=(p+m)/2}return{g:t,xC:n,xR0:i,xR1:s,xA:o,xH:g,crown:a,roofY:u,baseW:l,baseY:c,roof:x,posts:Mh(t,e)}}function Mh(r,t){let e=[];if(r.b&&e.push([r.b[0]*t,r.b[1]*t]),Array.isArray(r.posts))for(let n of r.posts)e.push([n[0]*t,n[1]*t]);else if(r.posts){let n=r.posts==="school"?.8:1.45,i=r.posts==="school"?.09:.12,s=r.side[0]*t,o=r.side[1]*t-(r.posts==="school"?1.1:.4),a=Math.max(1,Math.round((o-s)/n));for(let u=1;u<=a;u++){let l=s+(o-s)*u/a;e.push([l-i/2,l+i/2])}}return e}var Xr=(r,t)=>{for(let e of r.posts)if(t>e[0]&&t<e[1])return!0;return!1};function wo(r,t,e,n){let i=t.baseW(e),s=t.baseY(e),o=Math.max(s,t.roof(e)),a=o-s,u=t.roofY-s,l=t.g.tumble*Math.max(0,Math.min(1,a/Math.max(.05,u)))*u,c=i-(r.S.belt?l*Math.min(1,a/Math.max(.05,u))*1:l),h=t.g.rail?Math.min(t.g.rail,a*.45):Math.min(a*.18,.06),f=t.crown*Math.min(1,a/Math.max(.05,u)),d=r.S.belt?Math.min(.018,a*.04):0,x=m=>[i+(c-i)*m+d*Math.sin(Math.PI*m),s+m*(a-h)],g=[];if(g.push([i,s]),n===At){let m=Math.min(a,.05)/Math.max(a-h,1e-4),M=Math.min(1,m);g.push(x(M),x(M+(1-M)*.45),x(1))}else g.push(x(1));g.push([c*.985+d*.3,o-h*.25]);let p=n===At?4:2;for(let m=1;m<=p;m++){let M=m/p*Math.PI/2;g.push([c*.97*me(Math.cos(M),.55),o+f*me(Math.sin(M),.8)])}return g[g.length-1][0]=0,g}function Eo(r,t,e){let n=t.g,i=r.L,s=[t.xC,t.xR0,t.xR1,t.xA],o=e===At,a=o?r.S.fleet?8:14:4;for(let u=1;u<a;u++)s.push(t.xC+(t.xA-t.xC)*u/a);for(let u of n.side||[])s.push(u*i);if(n.hdr&&s.push(t.xH),o)for(let u of t.posts)s.push(u[0],u[1]);if(o){n.rearSide&&s.push(n.rearSide[0]*i,n.rearSide[1]*i);for(let u of[.25,.5,.75])s.push(t.xR1+(t.xA-t.xR1)*u,t.xC+(t.xR0-t.xC)*u);r.S.fleet&&s.push(t.xR1+.07,t.xR1+.15,t.xR1-.1,t.xR1-.22,t.xR0+.1,t.xR0+.22),r.S.heavy&&!r.S.bus&&s.push(t.xR1-.05,t.xR1-.025,t.xR1+.025,t.xR1+.045),r.S.fleet&&t.xR0-t.xC>.3&&(!r.S.boot||t.g.softTop)&&s.push(t.xR0-.05,t.xR0-.12)}else e===qt&&s.push(t.xR1+(t.xA-t.xR1)*.5,t.xC+(t.xR0-t.xC)*.5);return wi(s.filter(u=>u>=t.xC&&u<=t.xA),.002)}var Kr=new Bt,To=new oe,Ao=new Zt,Ro=new k,Co=new k;function _t(r,t,e,n=0,i=0,s=0,o=1,a=1,u=1){return To.set(n,i,s),Ao.setFromEuler(To),Ro.set(r,t,e),Co.set(o,a,u),Kr.compose(Ro,Ao,Co)}function D(r,t,e,n,i,s,o,a,u,l=0,c=0,h=0){r.geo(new Nt(n,i,s),t,e,_t(o,a,u,l,c,h))}function Ii(r,t,e,n,i,s,o,a,u,l=8){r.geo(new Ce(.5,l,Math.max(4,l-2)),t,e,_t(o,a,u,0,0,0,n,i,s))}function Un(r,t,e,n,i,s,o,a,u=10,l=!1){r.geo(new It(n,n,i,u,1,l),t,e,_t(s,o,a,0,0,-Math.PI/2))}function yh(r,t,e=10,n=!1){let i=n&&t.car,s=i?t.R:t.R+.01,o=(u,l)=>{if(!i)return t.planW(u)*.965;let c=ue(t,u,l);return(c>0?c:t.planW(u)*.965)-.004},a=K(Ni);for(let u of t.wheels)for(let l of[1,-1]){let c=(t.hw-.42)*l,h=t.S.fleet?Math.max(t.wr*.5,Math.min(t.bottom(u+s+.02),t.bottom(u-s-.02))):Math.min(t.wr*.5,t.bottom(u+s+.02)),f=[[u-s,h]];for(let g=0;g<=e;g++){let p=Math.PI-g/e*Math.PI;f.push([u+Math.cos(p)*s,t.wr+Math.sin(p)*s])}f.push([u+s,h]);for(let g=0;g<f.length-1;g++){let[p,m]=f[g],[M,_]=f[g+1],b=-(_-m),S=M-p,E=Math.hypot(b,S)||1;b/=E,S/=E;let I=l*o(p,m+.003),R=l*o(M,_+.003),v=r.vert(p,m,I,b,S,0,a,y.TRIM),w=r.vert(M,_,R,b,S,0,a,y.TRIM),T=r.vert(M,_,c,b,S,0,a,y.TRIM),P=r.vert(p,m,c,b,S,0,a,y.TRIM);l>0?(r.tri(v,T,w),r.tri(v,P,T)):(r.tri(v,w,T),r.tri(v,T,P))}let d=r.vert(u,t.wr,c,0,0,l,a,y.TRIM),x=f.map(([g,p])=>r.vert(g,p,c,0,0,l,a,y.TRIM));for(let g=0;g<x.length-1;g++)l>0?r.tri(d,x[g],x[g+1]):r.tri(d,x[g+1],x[g])}}function bh(r,t,e){let n=K(Ni),i=t.S.bottom?Ne(t.S.bottom)(0)*t.H+.02:.2,s=[];for(let o of[e[1],e[e.length-2]]){let a=t.planW(o)*.9;s.push(r.vert(o,i,-a,0,-1,0,n,y.TRIM),r.vert(o,i,a,0,-1,0,n,y.TRIM))}r.tri(s[0],s[2],s[3]),r.tri(s[0],s[3],s[1])}function ue(r,t,e){if(t<r.x0||t>r.x1)return-1;let n=r.lean(t,e);if(n&&(t+=t>r.mid?n:-n,t<r.x0||t>r.x1))return-1;let i=r.stations;if(i){let a=0,u=i.length-1;for(;u-a>1;){let h=a+u>>1;i[h]<=t?a=h:u=h}let l=Yr(Io(r,a),e),c=Yr(Io(r,u),e);if(l>=0&&c>=0)return l+(c-l)*Math.max(0,Math.min(1,(t-i[a])/Math.max(1e-6,i[u]-i[a])))}let s=Math.round(t*1e3),o=r.cache.get(s);return o||(o=Bn(r,s/1e3,At),r.cache.set(s,o)),Yr(o,e)}function Io(r,t){let e=r.cache.get(-1-t);return e||(e=Bn(r,r.stations[t],At),r.cache.set(-1-t,e)),e}function Yr(r,t){if(t<r[0][1]||t>r[r.length-1][1])return-1;for(let e=1;e<r.length;e++)if(t<=r[e][1]){let n=r[e-1],i=r[e],s=(t-n[1])/Math.max(1e-6,i[1]-n[1]);return n[0]+(i[0]-n[0])*s}return-1}function Qr(r,t,e,n,i,s){let o=0,a=4;for(let u=0;u<22;u++){let l=(o+a)/2,c=ue(r,t+i*l,e);c>=0&&Math.abs(n+s*l)<=c?o=l:a=l}return o}function Zr(r,t){let e=r.mid,n=r.mid;for(let s of r.wheels)e=Math.max(e,s+r.R),n=Math.min(n,s-r.R);if(t){let s=Math.max(.12,Math.min(.6,r.x1-e-.05));return{front:t,ox:r.x1-s,sx:1,yb:r.bottom(r.x1-.06),yt:r.yc(r.x1-.22)}}let i=Math.max(.12,Math.min(.6,n-r.x0-.05));return r.bed&&(i=Math.min(i,Math.max(.03,r.bed[0]-r.x0-.03))),{front:t,ox:r.x0+i,sx:-1,yb:r.bottom(r.x0+.06),yt:r.yc(r.x0+.22)}}function ts(r,t,e,n,i,s=24){let o=e.e||3,a=(e.q[0]+e.q[1])/2,u=(e.q[1]-e.q[0])/2,l=(e.f[0]+e.f[1])/2,c=(e.f[1]-e.f[0])/2,h=[];for(let f=0;f<=s;f++){let d=f%s/s*Math.PI*2,x=me(Math.cos(d),2/o),g=me(Math.sin(d),2/o),p=[];for(let m of i){let M=x*m,_=g*m,b=a+u*M,S=l+c*_*(1+(e.taper||0)*M)+(e.slant||0)*M,E=t.yb+S*(t.yt-t.yb),I=r.tipX(Math.min(.995,Math.abs(b)),t.front),v=(t.front?Math.max(I,t.ox+.14):Math.min(I,t.ox-.14))-t.ox,w=b*r.hw*n,T=Math.hypot(v,w)||1,P=v/T,A=w/T,C=Qr(r,t.ox,E,0,P,A),L=(e.lift||.004)+(e.bulge||0)*Math.max(0,1-m*m);p.push([t.ox+P*(C+L),E,A*(C+L)])}h.push(p)}return h}function pn(r,t,e,n,i={}){let s=!1;t:for(let o=0;o<t.length-1;o++)for(let a=0;a<t[0].length-1;a++){let u=t[o][a],l=t[o+1][a],c=t[o+1][a+1],h=t[o][a+1],f=c[0]-u[0],d=c[1]-u[1],x=c[2]-u[2],g=h[0]-l[0],p=h[1]-l[1],m=h[2]-l[2],M=d*m-x*p,_=x*g-f*m,b=f*p-d*g,S=n(u),E=M*S[0]+_*S[1]+b*S[2];if(Math.abs(E)>1e-9){s=E<0;break t}}le(r,t,e,{...i,flip:s})}var vh={head:{q:[.5,.97],f:[.6,.86],e:3,slant:.05,taper:.25,bulge:.012,lift:.006,ind:.9},grille:{q:[-.44,.44],f:[.27,.5],e:5,lift:.004,bezel:gt},intake:{q:[-.62,.62],f:[.07,.3],e:5,lift:.003},tail:{q:[.52,.98],f:[.62,.84],e:3.4,slant:.04,taper:.2,bulge:.008,lift:.006,rev:.66,bar:!0},plateF:null,plateR:.4},st={sedan:{head:{q:[.38,.975],f:[.62,.92],e:3.2,slant:.1,taper:.55,bulge:.008,lift:.006,ind:.9,drl:"L"},grille:{q:[-.48,.48],f:[.34,.68],e:5,lift:.004,bezel:gt,slats:3,slatHex:2763824},intake:{q:[-.6,.6],f:[.08,.26],e:7,lift:.003},fog:{q:[.75,.87],f:[.13,.22],e:2.6},tail:{q:[.36,.985],f:[.7,.9],e:4,slant:.04,taper:.35,bulge:.006,lift:.006,rev:.5,bar:!0},plateF:.24,plateR:.45},compact:{head:{q:[.44,.97],f:[.6,.88],e:3.4,slant:.06,taper:.25,bulge:.01,lift:.006,ind:.9},grille:{q:[-.4,.4],f:[.46,.64],e:6,lift:.004,slats:2,slatHex:2763824},intake:{q:[-.64,.64],f:[.08,.32],e:6,lift:.003},tail:{q:[.5,.985],f:[.62,.9],e:3.5,taper:.2,bulge:.008,lift:.006,rev:.66,bar:!1},plateR:.4},taxi:{head:{q:[.52,.95],f:[.5,.84],e:7,bulge:.006,lift:.006,ind:.9},grille:{q:[-.48,.48],f:[.34,.76],e:8,lift:.005,bezel:gt,slats:4},intake:null,tail:{q:[.58,.985],f:[.5,.86],e:7,bulge:.004,lift:.006,rev:.7,bar:!1},plateF:.2,plateR:.3},ghostwake:{head:{q:[.45,.96],f:[.55,.8],e:2.4,slant:.12,taper:.5,bulge:.01,lift:.006,ind:.9,drl:"L"},grille:null,intake:{q:[-.7,.7],f:[.1,.36],e:4,lift:.004},tail:{q:[.3,.985],f:[.6,.76],e:6,slant:.03,bulge:.004,lift:.006,rev:.4,bar:!0},plateF:.2},sports:{head:{q:[.48,.97],f:[.62,.8],e:2.6,slant:.1,taper:.4,bulge:.01,lift:.006,ind:.9},grille:null,intake:{q:[-.62,.62],f:[.12,.38],e:4,lift:.004},tail:{q:[.4,.98],f:[.62,.8],e:4,slant:.05,bulge:.006,lift:.006,rev:.5,bar:!0},plateF:.2},muscle:{head:{q:[.52,.94],f:[.5,.82],e:6,lift:.006,bulge:.008,ind:2},grille:{q:[-.5,.5],f:[.4,.82],e:6,lift:.004,bezel:gt},intake:{q:[-.5,.5],f:[.08,.26],e:6,lift:.003},tail:{q:[.3,.97],f:[.56,.84],e:6,bulge:.006,lift:.006,rev:.4,bar:!0}},pickup:{head:{q:[.56,.96],f:[.55,.88],e:5,bulge:.01,lift:.006,ind:.9},grille:{q:[-.54,.54],f:[.36,.86],e:7,lift:.005,bezel:gt},intake:{q:[-.6,.6],f:[.08,.24],e:6,lift:.003},tail:{q:[.74,.95],f:[.55,.92],e:6,bulge:.004,lift:.006,rev:.83,bar:!1},plateR:.3},van:{head:{q:[.5,.96],f:[.62,.92],e:3,slant:.04,taper:.2,bulge:.012,lift:.006,ind:.88,drl:"L"},grille:{q:[-.42,.42],f:[.42,.7],e:5,lift:.004,slats:2,slatHex:2763824},intake:{q:[-.6,.6],f:[.08,.3],e:6,lift:.003},tail:{q:[.8,.95],f:[.45,.92],e:5,bulge:.004,lift:.006,rev:.86,bar:!1},plateR:.3},truck:{head:{q:[.6,.94],f:[.1,.25],e:5,bulge:.01,lift:.008,ind:.88},grille:{q:[-.5,.5],f:[.32,.7],e:8,lift:.006,bezel:gt},intake:null,tail:null,plateF:.06}};st.police={...st.sedan,fog:null,grille:{...st.sedan.grille,bezel:1711135}};st.policeOld=st.police;st.pickupOld=st.pickup;st.muscleOld=st.muscle;st.vanOld={...st.van,plateF:null};st.truckOld={...st.truck,plateF:null};st.midsize={head:{q:[.5,.94],f:[.6,.88],e:5,slant:.04,taper:.2,bulge:.006,lift:.006,ind:.9,units:"proj",drl:!0,rim:.05},grille:{q:[-.48,.48],f:[.28,.76],e:6,lift:.005,bezel:gt,slats:4},intake:{q:[-.6,.6],f:[.07,.22],e:7,lift:.003},tail:{q:[.42,.95],f:[.66,.9],e:6,slant:0,taper:.1,bulge:.005,lift:.006,rev:.5,bar:!0,units:"ring"},plateF:null,plateR:.42};st.suv={head:{q:[.56,.97],f:[.64,.86],e:7,bulge:.008,lift:.006,ind:.9,drl:"L"},grille:{q:[-.54,.54],f:[.3,.88],e:9,lift:.006,bezel:gt,slats:3},intake:{q:[-.6,.6],f:[.06,.22],e:7,lift:.003},tail:{q:[.74,.985],f:[.5,.95],e:7,bulge:.004,lift:.006,rev:.76,bar:!1,units:"blocks"},plateF:null,plateR:.34};st.pickup={head:{q:[.6,.97],f:[.55,.86],e:7,bulge:.008,lift:.006,ind:.9,units:"quad",drl:!0,rim:.06},grille:{q:[-.55,.55],f:[.3,.88],e:9,lift:.006,bezel:2763824,slats:3,rings:!0},intake:{q:[-.62,.62],f:[.05,.2],e:7,lift:.003},tail:{q:[.75,.975],f:[.5,.95],e:7,bulge:.004,lift:.006,rev:.84,bar:!1,units:"blocks"},plateF:null,plateR:.3};st.crewcab={head:{q:[.58,.97],f:[.55,.88],e:7,bulge:.008,lift:.006,ind:.9,units:"proj",drl:!0,rim:.06},grille:{q:[-.56,.56],f:[.3,.9],e:9,lift:.006,bezel:gt,slats:2},intake:{q:[-.62,.62],f:[.05,.2],e:7,lift:.003},tail:{q:[.75,.975],f:[.5,.95],e:7,bulge:.004,lift:.006,rev:.84,bar:!1,units:"blocks"},plateF:null,plateR:.3};st.compact={head:{q:[.46,.975],f:[.58,.86],e:3.6,slant:.07,taper:.45,bulge:.008,lift:.006,ind:.9,drl:"L"},grille:{q:[-.44,.44],f:[.32,.7],e:5,lift:.005,bezel:gt,slats:3},intake:{q:[-.6,.6],f:[.07,.24],e:6,lift:.003},tail:{q:[.66,.985],f:[.5,.95],e:4,slant:.03,taper:.2,bulge:.006,lift:.006,rev:.74,bar:!1,units:"ring"},plateF:null,plateR:.42};st.sedan={head:{q:[.44,.97],f:[.68,.86],e:6,slant:.03,taper:.15,bulge:.005,lift:.006,ind:.9,units:"blade",rim:.07},grille:{q:[-.6,.6],f:[.2,.56],e:7,lift:.005,bezel:gt,rim:.035,slats:6,slatHex:4869717,slatH:.007,fan:!0},intake:null,brow:{f:.775,h:.028},pocket:{q:[.68,.88],f:[.17,.36],e:5},fog:{q:[.71,.85],f:[.23,.29],e:6},splitter:{q:[-.74,.74],f:[.05,.1],e:8},tail:{q:[.4,.95],f:[.62,.9],e:7,slant:0,taper:.05,bulge:.005,lift:.006,rev:.46,bar:!0,units:!0},plateF:null,plateR:.4};st.police={...st.sedan,fog:null,grille:{...st.sedan.grille,bezel:1711135}};st.taxi=st.sedan;st.crossover={head:{q:[.5,.975],f:[.66,.86],e:5,slant:.05,taper:.3,bulge:.008,lift:.006,ind:.9,drl:"L"},grille:{q:[-.48,.48],f:[.3,.8],e:7,lift:.005,bezel:gt,slats:3},intake:{q:[-.62,.62],f:[.06,.22],e:7,lift:.003},tail:{q:[.55,.93],f:[.6,.9],e:6,bulge:.005,lift:.006,rev:.7,bar:!0,units:"bar"},plateF:null,plateR:.36};st.muscle={head:{q:[.58,.95],f:[.5,.82],e:6,bulge:.008,lift:.006,ind:2,units:"round",rim:.06},grille:{q:[-.58,.58],f:[.42,.86],e:8,lift:.004,bezel:1711135,slats:2},intake:{q:[-.56,.56],f:[.08,.28],e:6,lift:.003},tail:{q:[.16,.97],f:[.56,.86],e:8,bulge:.006,lift:.006,rev:.12,bar:!1,units:"bar"},plateF:null,plateR:.36};st.sports={head:{q:[.5,.97],f:[.58,.8],e:3,slant:.12,taper:.4,bulge:.01,lift:.006,ind:.9,drl:"L"},grille:{q:[-.4,.4],f:[.2,.46],e:6,lift:.004,bezel:1711135,slats:2,slatHex:2763824},intake:{q:[-.66,.66],f:[.07,.2],e:6,lift:.003},tail:{q:[.44,.98],f:[.6,.82],e:4,slant:.05,bulge:.006,lift:.006,rev:.5,bar:!1,units:"ring"},plateF:null,plateR:.34};st.convertible={head:{q:[.5,.975],f:[.58,.86],e:4,slant:.05,taper:.4,bulge:.008,lift:.006,ind:.9,drl:"L"},grille:{q:[-.46,.46],f:[.3,.74],e:5,lift:.005,bezel:gt,slats:4},intake:{q:[-.56,.56],f:[.07,.22],e:7,lift:.003},tail:{q:[.4,.985],f:[.64,.9],e:6,slant:.02,taper:.2,bulge:.006,lift:.006,rev:.52,bar:!0,units:!0},plateF:null,plateR:.4};st.minivan={head:{q:[.48,.975],f:[.62,.9],e:3.4,slant:.06,taper:.35,bulge:.01,lift:.006,ind:.9,drl:"L"},grille:{q:[-.42,.42],f:[.4,.74],e:5,lift:.005,bezel:gt,slats:2},intake:{q:[-.62,.62],f:[.06,.28],e:6,lift:.003},tail:{q:[.74,.94],f:[.6,.96],e:5,bulge:.005,lift:.006,rev:.82,bar:!1,units:"ring"},plateF:null,plateR:.36};st.van={head:{q:[.56,.97],f:[.56,.9],e:7,bulge:.008,lift:.006,ind:.9,units:"proj",drl:!0,rim:.06},grille:{q:[-.52,.52],f:[.32,.88],e:8,lift:.006,bezel:gt,slats:3},intake:{q:[-.62,.62],f:[.06,.22],e:7,lift:.003},tail:{q:[.8,.95],f:[.45,.95],e:7,bulge:.004,lift:.006,rev:.86,bar:!1,units:"blocks"},plateF:null,plateR:.3};st.truck={head:{q:[.6,.96],f:[.5,.82],e:7,bulge:.008,lift:.007,ind:.9},grille:{q:[-.56,.56],f:[.3,.92],e:9,lift:.006,bezel:gt,slats:4,rings:!0},intake:null,tail:null,plateF:null};st.semi={head:{q:[.7,.97],f:[.3,.56],e:7,bulge:.008,lift:.007,ind:.9},grille:{q:[-.6,.6],f:[.12,.94],e:12,lift:.006,bezel:gt,slats:7,rings:!0},intake:null,tail:null,plateF:null};st.schoolbus={head:{q:[.6,.94],f:[.32,.5],e:5,bulge:.006,lift:.006,ind:.9},grille:{q:[-.32,.32],f:[.3,.56],e:7,lift:.005,bezel:1711135,slats:3},intake:null,tail:{q:[.62,.92],f:[.28,.5],e:5,bulge:.004,lift:.006,rev:.74,bar:!1},plateF:null,plateR:.36};st.citybus={head:{q:[.58,.95],f:[.3,.62],e:4,slant:.06,bulge:.008,lift:.006,ind:.9,drl:"L"},grille:null,intake:null,tail:{q:[.66,.95],f:[.36,.72],e:5,bulge:.004,lift:.006,rev:.78,bar:!1},plateF:null,plateR:.3};Object.assign(st,xo(st));for(let[r,t]of Object.entries(xe))st[r]=st[t.base];for(let r in st)st[r].plateF!=null&&(st[r]={...st[r],plateF:null});function ko(r){let t=hh(r);return{...vh,...st[t]||st[kn(r).face]||{}}}function ut(r,t,e,n,i,s,o,a,u=24){let l=t.stations&&!n.bulge&&n.f[1]-n.f[0]>.36&&n.q[1]-n.q[0]>.5,c=ts(t,e,n,i,n.bulge&&u>16||n.rings?[1,.72,.38,0]:l?[1,.5,0]:[1,0],u),h={col:K(o),cls:a,u:0,v:0};pn(r,c,(f,d,x)=>(s&&(h.u=(s(x)+.5)/8,h.v=.5),h),f=>[f[0]-e.ox,0,f[2]],{crease:.3,cull:!!n.fan})}function On(r,t,e,n,i,s,o,a,u=24){let l=ts(t,e,{...n,lift:(n.lift||.004)*.5,bulge:0},i,[1+s,1],u),c={col:K(o),cls:a};pn(r,l,()=>c,h=>[h[0]-e.ox,0,h[2]],{crease:.3})}function Po(r,t,e,n,i,s){let o=e.yb+n*(e.yt-e.yb),a=e.front?-1e9:1e9;for(let h of[-i,0,i])for(let f of[-s,s]){let d=Qr(t,e.ox,o+f,h,e.sx,0),x=e.ox+e.sx*d;a=e.front?Math.max(a,x):Math.min(a,x)}a+=e.sx*.008;let u=K(J),l=e.sx,c=[];for(let[h,f,d,x]of[[-i,-s,0,0],[i,-s,1,0],[i,s,1,1],[-i,s,0,1]]){let g=1-d;c.push(r.vert(a,o+f,h*l,l,0,0,u,0,.625+g*.375,.25+x*.5))}return r.tri(c[0],c[2],c[1]),r.tri(c[0],c[3],c[2]),{x:a,y:o}}function Sh(r,t,e,n,i,s,o=0){let a=ko(i);if(n.car&&n.S.plan){let p=m=>m&&m.q[1]>.88&&m.q[0]<.7?{...m,q:[m.q[0],.88]}:m;a={...a,head:p(a.head),tail:p(a.tail)}}let u=n.hw,l=Zr(n,!0),c=n.S,h=s===At,f=i.id==="sports"||i.id==="ghostwake"||i.id==="police",d=h&&o>=3,x=h?c.fleet?d?12:16:18:10,g=c.fleet?d?12:16:24;if(a.head){let p=a.head,m=p.f[1]-p.f[0],M=p.q[1]-p.q[0],_=p.lift+(p.bulge||0)+.003;for(let b of[1,-1]){h&&On(r,n,l,p,b,p.rim!=null?p.rim:.1,1447963,y.CHROME,g);let S=b<0?0:1;if(!h){let R=ts(n,l,{...p,q:[p.q[0],Math.min(p.q[1],.93)],bulge:0,lift:.02},b,[1,.5,0],6),v={col:K(J),cls:0,u:0,v:.5};pn(t,R,(w,T)=>(v.u=((T===0?4:S)+.5)/8,v),w=>[w[0]-l.ox,0,w[2]],{crease:.3});continue}if(ut(t,n,l,p.units==="blade"?{...p,fan:!0}:p,b,()=>4,J,0,x),p.units==="blade"){for(let R of[.24,.5]){let v=.036/n.hw,w=.036/Math.max(.1,l.yt-l.yb),T=p.q[0]+M*R,P=p.f[0]+m*.4+(p.slant||0)*(R*2-1)*.5;ut(t,n,l,{q:[T-v,T+v],f:[P-w,P+w],e:2,bulge:.005,lift:_,fan:!0},b,()=>S,J,0,10)}ut(t,n,l,{q:[p.q[0]+M*.03,p.q[1]-M*.03],f:[p.f[1]-m*.2,p.f[1]-m*.06],e:10,slant:p.slant,taper:(p.taper||0)*.3,lift:_,fan:!0},b,()=>2,J,0,12),ut(t,n,l,{q:[p.q[1]-M*.15,p.q[1]-M*.05],f:[p.f[0]+m*.12,p.f[1]-m*.1],e:10,lift:_,fan:!0},b,()=>2,J,0,8);continue}if(p.units){let R=p.units==="quad"||p.units==="round"?[[.05,.47],[.53,.94]]:p.units==="slim"?[[.08,.9]]:[[.06,.58]],v=p.units==="slim"?[.3,.62]:p.units==="round"?[.12,.88]:[.14,p.drl?.68:.86];for(let[w,T]of R){let P={q:[p.q[0]+M*w,p.q[0]+M*T],f:[p.f[0]+m*v[0],p.f[0]+m*v[1]],e:p.units==="round"?2:4,slant:(p.slant||0)*(T-w),lift:_,bulge:.004};ut(t,n,l,P,b,()=>S,J,0,p.units==="round"?12:10)}if(p.drl){let w={q:[p.q[0]+M*.04,p.q[1]-M*.04],f:[p.f[1]-m*.22,p.f[1]-m*.08],e:8,slant:p.slant,taper:(p.taper||0)*.3,lift:_};ut(t,n,l,w,b,()=>2,J,0,12)}continue}let E=.042/n.hw,I=.042/Math.max(.1,l.yt-l.yb);for(let R of[.3,.6]){let v=p.q[0]+M*R,w=p.f[0]+m*.4+(p.slant||0)*(R*2-1)*.9;ut(t,n,l,{q:[v-E,v+E],f:[w-I,w+I],e:2,bulge:.006,lift:_},b,()=>S,J,0,10)}if(p.drl==="L")ut(t,n,l,{q:[p.q[0]+M*.06,p.q[1]-M*.04],f:[p.f[1]-m*.2,p.f[1]-m*.06],e:8,slant:p.slant,taper:p.taper*.3,lift:_},b,()=>2,J,0,16),ut(t,n,l,{q:[p.q[1]-M*.12,p.q[1]-M*.04],f:[p.f[0]+m*.25,p.f[1]-m*.1],e:8,lift:_},b,()=>2,J,0,12);else{let R={q:[p.q[0]+M*.04,p.q[1]-M*.05],f:[p.f[1]-m*.24,p.f[1]-m*.1],e:6,slant:p.slant,lift:_};ut(t,n,l,R,b,()=>2,J,0,16)}}}if(a.grille&&!h&&c.fleet&&(On(r,n,l,a.grille,1,.07,a.grille.bezel||1711135,y.CHROME,10),ut(r,n,l,{...a.grille,bulge:0},1,null,_e,y.TRIM,10)),a.grille&&h){let p=a.grille;On(r,n,l,p,1,p.rim||.06,f?1711135:p.bezel||1711135,f?y.TRIM:y.CHROME,g),ut(r,n,l,p.fan?{...p,fan:!0}:p,1,null,_e,y.TRIM,g);let m=p.slats||3,M=p.slatH||.011;for(let _=0;_<m;_++){let b=(_+.8)/(m+.6),S=p.f[0]+(p.f[1]-p.f[0])*b,E={q:[p.q[0]*.94,p.q[1]*.94],f:[S-M,S+M],e:8,lift:(p.lift||.004)+.006,fan:!!p.fan};ut(r,n,l,E,1,null,f||p.slatHex?p.slatHex||2763824:10133156,f||p.slatHex?y.TRIM:y.CHROME,12)}}if(a.intake&&h&&(ut(r,n,l,a.intake,1,null,_e,y.TRIM,g),i.id==="sports"||i.id==="ghostwake"||i.id==="muscle"||i.id==="police"))for(let p of[1,-1])ut(r,n,l,{q:[.7,.93],f:[.14,.32],e:4,lift:.004},p,null,_e,y.TRIM,12);if(a.brow&&h&&a.head){let p=a.brow,m=a.head.q[0]+.03;ut(r,n,l,{q:[-m,m],f:[p.f-p.h,p.f+p.h],e:8,lift:.004,fan:!0},1,null,921361,y.TRIM,14),ut(t,n,l,{q:[-m+.01,m-.01],f:[p.f+p.h*.1,p.f+p.h*.55],e:10,lift:.007,fan:!0},1,()=>2,J,0,12)}if(a.pocket&&h)for(let p of[1,-1])ut(r,n,l,{...a.pocket,lift:.004,fan:!0},p,null,_e,y.TRIM,10);if(a.splitter&&h&&ut(r,n,l,{...a.splitter,lift:.004,fan:!0},1,null,1908514,y.TRIM,12),a.fog&&h&&a.pocket)for(let p of[1,-1])ut(t,n,l,{...a.fog,lift:.007,fan:!0},p,()=>p<0?0:1,J,0,8);else if(a.fog&&h)for(let p of[1,-1]){let m={...a.fog,lift:.005};On(r,n,l,m,p,.25,_e,y.TRIM,12),ut(t,n,l,{...m,lift:.007},p,()=>p<0?0:1,J,0,12)}if(a.plateF!=null&&Po(t,n,l,a.plateF,c.range?.26:.24,c.range?.06:.058),a.tail){let p=Zr(n,!1),m=a.tail,M=_=>_[2]>0?3:0;for(let _ of[1,-1]){if(h&&On(r,n,p,m,_,.06,1575178,y.CHROME,g),h&&m.units){wh(e,n,p,m,_,x);continue}ut(e,n,p,h?m:{...m,bulge:0},_,b=>{let S=Math.abs(b[2]);return S<m.rev*u+.02*u&&S>m.rev*u-.1*u?1:S>.95*u?2:b[2]>0?3:0},J,0,x)}if(m.bar){let _=m.f[0]+(m.f[1]-m.f[0])*.55,b=h&&m.units?m.units==="bar"?.016:.012:.022;ut(e,n,p,{q:[-m.q[0]-.02,m.q[0]+.02],f:[_-b,_+b],e:8,lift:.006},1,M,J,0,h?16:8)}Po(e,n,p,a.plateR,.24,.058),h&&ut(r,n,p,{q:[-.62,.62],f:[.06,.22],e:6,lift:.004},1,null,et,y.TRIM,g)}}var cn=r=>r[2]>0?3:0;function wh(r,t,e,n,i,s){ut(r,t,e,n,i,()=>4,J,0,s);let o=n.q[1]-n.q[0],a=n.f[1]-n.f[0],u=n.lift+(n.bulge||0)+.003,l=x=>n.q[0]+o*x,c=x=>n.f[0]+a*x,h=n.units;if(h==="ring"){let x=.028/t.hw,g=.028/Math.max(.1,e.yt-e.yb),p=l(.2),m=l(.93),M=c(.14),_=c(.88);ut(r,t,e,{q:[p,m],f:[M,_],e:4,slant:n.slant,taper:(n.taper||0)*.6,lift:u},i,cn,J,0,16),ut(r,t,e,{q:[l(.12),m-x],f:[M+g,_-g],e:5,slant:n.slant,taper:(n.taper||0)*.6,lift:u+.002},i,()=>4,J,0,12),ut(r,t,e,{q:[l(.38),l(.72)],f:[c(.4),c(.62)],e:6,lift:u+.004},i,()=>1,J,0,8),ut(r,t,e,{q:[l(.03),l(.15)],f:[c(.22),c(.78)],e:5,lift:u},i,()=>2,J,0,8);return}if(h==="bar"){let x=c(.55),g=.016/Math.max(.1,e.yt-e.yb);ut(r,t,e,{q:[n.q[0]-.02,l(.95)],f:[x-g,x+g],e:8,slant:n.slant,lift:u},i,cn,J,0,12),ut(r,t,e,{q:[l(.5),l(.92)],f:[c(.74),c(.86)],e:8,slant:n.slant,lift:u},i,cn,J,0,8),ut(r,t,e,{q:[l(.06),l(.3)],f:[c(.14),c(.4)],e:6,lift:u},i,()=>1,J,0,8),ut(r,t,e,{q:[l(.6),l(.92)],f:[c(.14),c(.34)],e:6,lift:u},i,()=>2,J,0,8);return}if(h==="blocks"){ut(r,t,e,{q:[l(.74),l(.93)],f:[c(.05),c(.95)],e:8,lift:u},i,cn,J,0,10);for(let[x,g,p]of Eh)ut(r,t,e,{q:[l(.1),l(.64)],f:[c(x),c(g)],e:6,lift:u},i,p,J,0,8);return}let f=l(.24),d=n.q[1]-o*.13;for(let[x,g]of[[.2,.36],[.56,.72]])ut(r,t,e,{q:[f,d],f:[c(x),c(g)],e:8,slant:n.slant,lift:u},i,cn,J,0,12);ut(r,t,e,{q:[l(.04),l(.19)],f:[c(.18),c(.78)],e:5,lift:u},i,()=>1,J,0,10),ut(r,t,e,{q:[n.q[1]-o*.1,n.q[1]-o*.03],f:[c(.18),c(.78)],e:5,lift:u},i,()=>2,J,0,10)}var Eh=[[.6,.94,cn],[.36,.54,()=>1],[.06,.3,()=>2]];function Th(r,t,e=10){let i={col:K(J),cls:y.PAINT};for(let s of t.wheels)for(let o of[1,-1]){let a=[];for(let u=0;u<=e;u++){let l=u/e*Math.PI,c=Math.cos(l),h=Math.sin(l),f=[];for(let[d,x]of t.car?[[-.008,-.025],[.012,.008],[.04,0]]:[[-.01,-.03],[.02,.016],[.065,.001]]){let g=t.R+d,p=s+c*g,m=t.wr+h*g,M=ue(t,p,Math.min(m,t.yc(p)-.01));M<0&&(M=t.planW(p)*.99),f.push([p,m,o*(M+x)])}a.push(f)}pn(r,a,()=>i,u=>[u[0]-s,u[1]-t.wr,o*2],{crease:.2})}}function Bo(r,t){let e=Math.min(t.xR1-(t.xR1-t.xR0)*.45,t.xA-.95);return r.S.fleet?Math.max(e,t.xA-1.35):e}function Ah(r,t,e,n){let i=e.g,s=e.xA,o=e.xC,a=s-o;if(a<.6)return;let u=(s+o)/2,l=e.baseY(u),c=e.baseW(u)-.06,h=Math.min(.42,a*.25),f=De(e,e.baseY(s)+.14+(t.S.dashBack||0),!0),d=Math.min(s-.02,f-.03),x=Math.min(c,e.baseW(d)-.1-e.g.tumble*.14);D(r,bo,y.CABIN,h,.16,x*2,d-h*.5,e.baseY(d-h*.5)+.02,0,0,0,.12);let g=Bo(t,e),p=!!t.S.open,m=R=>p?.6:Math.max(.2,e.roof(R)-l-.08),M=p?t.S.floor*t.H:0,_=p?(R,v,w)=>{D(r,t.S.seat??Li,y.CABIN,.46,.14,w,R+.24,M+.2,v);let T=l+.22-M;r.geo(new An(.5,.6,2,6),t.S.seat??Li,y.CABIN,_t(R-.02,M+.06+T*.5,v,0,0,.14,.19,T/1.6,w*.92))}:(R,v,w)=>{let T=Math.min(1,m(R)/.62),P=l-.12;D(r,t.S.seat??Ri,y.CABIN,.13,.5*T,w,R,P+.25*T,v,0,0,.2),D(r,t.S.seat??Ri,y.CABIN,.1,.16*T,Math.min(w,.26)*.95,R-.07,P+.58*T,v,0,0,.12)},b=a>2&&(i.rear||p)&&!t.S.cargo;if(n.body!=="truck")for(let R of[1,-1])_(g,R*c*.47,Math.min(.5,c*.8));else for(let R of[1,-1])_(g,R*c*.5,.5);if(t.S.cargo){let R=g-.3,v=e.roof(R)-.06,w=i.tumble*(v-l);D(r,bo,y.CABIN,.05,v-l+.12,(c-w)*2,R,(v+l)/2-.06,0)}if(b&&p){let R=Math.max(o+.4,g-.85);for(let v of[1,-1])_(R,v*c*.45,Math.min(.46,c*.75))}else if(b){let R=Math.max(o+.35,g-.85),v=Math.min(1,m(R)/.56);D(r,Ri,y.CABIN,.14,.42*v,c*1.8,R,l-.12+.21*v,0,0,0,.26);for(let w of[1,-1])D(r,Ri,y.CABIN,.1,.14*v,.24,R-.08,l-.12+.48*v,w*c*.5,0,0,.2)}let S=d-h-.1,E=e.baseY(S)+.08,I=-c*.47;Kr.makeRotationY(Math.PI/2).premultiply(new Bt().makeRotationZ(-.45)).setPosition(S,E,I),r.geo(new Cn(.17,.02,4,10),1184532,y.CABIN,Kr),D(r,1184532,y.CABIN,.24,.05,.05,S+.1,E-.03,I,0,0,.5)}function Rh(r,t,e,n){let i=t.map(o=>o.map(a=>[a[0],a[1]-.012,a[2]*.985])),s={col:K(ah),cls:y.CABIN};le(r,i,(o,a,u)=>{let l=Ge(a,n);return e(u[0],l)?null:s},{flip:!0,crease:.4})}var Ch=[[.7,.75,0,.86,4],[.95,.96,0,.68,4],[1,1,.2,.26,3.2],[1,1,.62,0,2.6]],Ih=.88;function Ph(r,t,e,n,i=0){let s=e.length/2+.02,o=e.width/2+.01,a=n?t.S.fleet?i>=3?12:16:20:12,u=Ch,l=K(0),c=[];for(let m=0;m<=a;m++){let M=m/a*Math.PI*2,_=Math.cos(M),b=Math.sin(M),S=[];for(let E=0;E<u.length;E++){let[I,R,v,w,T]=u[E];S.push([me(_,2/T)*(s*I+v),me(b,2/T)*(o*R+v),w])}c.push(S)}let h=[];for(let m=0;m<=a;m++)h.push(c[m].map(([M,_,b])=>r.vert(M,.02,_,0,1,0,l,y.SHADOW,b,0)));let f=r.vert(0,.02,0,0,1,0,l,y.SHADOW,Ih,0);for(let m=0;m<a;m++){r.tri(f,h[m+1][0],h[m][0]);for(let M=0;M<u.length-1;M++)r.tri(h[m][M],h[m+1][M],h[m+1][M+1]),r.tri(h[m][M],h[m+1][M+1],h[m][M+1])}if(!n)return;let{wr:d,tw:x,ax:g,az:p}=Xt(e);for(let m of[g,-g])for(let M of[1,-1]){let _=M*p,b=d*.9,S=x*.5+.1,E=r.vert(m,.02,_,0,1,0,l,y.SHADOW,.7,0),I=[];for(let R=0;R<6;R++){let v=R/6*Math.PI*2;I.push(r.vert(m+Math.cos(v)*b,.02,_+Math.sin(v)*S,0,1,0,l,y.SHADOW,0,0))}for(let R=0;R<6;R++)r.tri(E,I[(R+1)%6],I[R])}}function Lh(r){let t=r.attributes.aCls,e=t.count,n=new Float32Array(e*3);for(let i=0;i<e;i++)t.getX(i)===y.SHADOW&&(n[i*3+1]=1);return r.morphAttributes.position=[new ct(n,3)],r.morphTargetsRelative=!0,r}function Nh(r,t){let e=new Ot,n=(c,h)=>{let f=e.count;for(let d=0;d<c.count;d++)e.vert(c.p[d*3],c.p[d*3+1],c.p[d*3+2],c.n[d*3],c.n[d*3+1],c.n[d*3+2],[c.c[d*3],c.c[d*3+1],c.c[d*3+2]],c.k[d],h+c.uv[d*2]*.5,c.uv[d*2+1]);for(let d of c.i)e.i.push(f+d);return e.count-f},i=r?n(r,0):0,s=t?n(t,.5):0;if(!e.count)return null;let o=e.build(),a=e.count,u=new Float32Array(a*3),l=new Float32Array(a*3);for(let c=0;c<i;c++)e.p[c*3]>0&&(u[c*3]=-.9);for(let c=i;c<i+s;c++)e.p[c*3]<0&&(l[c*3]=.9);return o.morphAttributes.position=[new ct(u,3),new ct(l,3)],o.morphTargetsRelative=!0,o}var Ho=r=>r<=0?0:r>=1?1:r*r*(3-2*r);function Dh(r,t,e){let n=0;for(let i of r.wheels){let s=Math.abs(t-i),o=(e>r.wr?Math.hypot(s,e-r.wr):s)-r.R;n=Math.max(n,1-Ho(Math.max(0,o)/(Oo*1.2)))}return n}function Fh(r,t,e,n,i=null){let o=r.carSide.length,a=new Set(r.carCrease||[]),u=r.carCrease&&r.carCrease.length>1?r.carCrease[0]:-1,l=r.carCrease&&r.carCrease.length>1?r.carCrease[r.carCrease.length-1]:-1,c=u>=0&&l===u+1?r.barrel:0,h=(g,p)=>g.map(([m,M])=>{let _=r.S.lean?r.lean(p,M):0;return[p+(p>r.mid?-_:_),M,m]}),f=g=>h(Bn(r,Math.max(r.x0+1e-4,Math.min(r.x1-1e-4,g)),At,0,!0),g),d=g=>r.bed&&(r.inBed(g-.03)||r.inBed(g+.03)||r.inBed(g)),x=[];for(let g=0;g<t.length;g++){let p=t[g],m=f(p-.01),M=f(p+.01),_=f(p),b=d(p),S=[];for(let v=0;v<n;v++){if(b&&v>=o-1){S.push(null);continue}let w=_[v],T=v>0?_[v-1]:null,P=v<n-1?_[v+1]:[_[v-1][0],_[v-1][1],-_[v-1][2]],A=0,C=0,L=0;for(let[Y,F]of[[T,w],[w,P]]){if(!Y)continue;let W=F[0]-Y[0],tt=F[1]-Y[1],at=F[2]-Y[2],nt=W*W+tt*tt+at*at;nt<1e-10||(A+=W/nt,C+=tt/nt,L+=at/nt)}let O=M[v][0]-m[v][0],z=M[v][1]-m[v][1],B=M[v][2]-m[v][2],N=z*L-B*C,G=B*A-O*L,V=O*C-z*A,q=Math.hypot(N,G,V);S.push(q>1e-9?[N/q,G/q,V/q]:null)}let E=(v,w,T)=>{let P=T[0]-w[0],A=T[1]-w[1],C=T[2]-w[2],L=M[v][0]-m[v][0],O=M[v][1]-m[v][1],z=M[v][2]-m[v][2],B=O*C-z*A,N=z*P-L*C,G=L*A-O*P,V=Math.hypot(B,N,G);return V>1e-9?[B/V,N/V,G/V]:null},I=i?new Array(2*n-1).fill(null):null,R=new Array(2*n-1);for(let v=0;v<n;v++){let w=S[v],T=e[g][v][1];if(v<o-1&&T>_[v][1]+1e-6){w=S[o-1];for(let P=v+1;P<o;P++)if(T<=_[P][1]){let A=(T-_[P-1][1])/Math.max(1e-6,_[P][1]-_[P-1][1]),C=S[P-1],L=S[P];if(C&&L){let O=C[0]+(L[0]-C[0])*A,z=C[1]+(L[1]-C[1])*A,B=C[2]+(L[2]-C[2])*A,N=Math.hypot(O,z,B)||1;w=[O/N,z/N,B/N]}else w=C||L;break}}if(R[v]=w,R[2*(n-1)-v]=w?[w[0],w[1],-w[2]]:null,i&&a.has(v)&&w&&T<=_[v][1]+1e-6&&Math.abs(e[g][v][2]-_[v][2])<.004){let P=E(v,_[v-1],_[v]),A=E(v,_[v],_[v+1]),C=Math.min(Ho((Math.min(p-r.x0,r.x1-p)-.12)/.26),v===u||r.charDive(p)?1-Dh(r,p,_[v][1]):1);if(P&&A&&C>.01){if(C<.999)for(let O of[P,A]){let z=w[0]+(O[0]-w[0])*C,B=w[1]+(O[1]-w[1])*C,N=w[2]+(O[2]-w[2])*C,G=Math.hypot(z,B,N)||1;O[0]=z/G,O[1]=B/G,O[2]=N/G}if(c){let O=(z,B)=>{let N=z===A?_[v+1]:_[v-1],G=N[0]-_[v][0],V=N[1]-_[v][1],q=N[2]-_[v][2],Y=Math.hypot(G,V,q)||1;G/=Y,V/=Y,q/=Y;let F=Math.cos(c),W=Math.sin(c)*B,tt=z[0]*F+G*W,at=z[1]*F+V*W,nt=z[2]*F+q*W,ht=Math.hypot(tt,at,nt)||1;z[0]=tt/ht,z[1]=at/ht,z[2]=nt/ht};v===u&&O(A,-1),v===l&&O(P,-1)}I[v]=P,R[v]=A;let L=2*(n-1)-v;I[L]=[A[0],A[1],-A[2]],R[L]=[P[0],P[1],-P[2]]}}}x.push(R),i&&i.push(I)}return x}var hn=0;function Hn(r,t=!0,e=!1,n=0,i=!1){let s=t?e?qt:At:He;hn=i&&s===At?1:0;let o;try{o=Vo(r,s,s===At&&!hn?n:0)}finally{hn=0}let a={body:o.acc.build(),shape:o.sh,gh:o.gs};return s!==He&&(a.glass=Lh(o.glassAcc.build()),a.lamps=Nh(o.headAcc.count?o.headAcc:null,o.tailAcc.count?o.tailAcc:null)),a}function Go(r){return r.livery==="police"||r.bus==="school"?15921904:null}function Lo(r,t,e,n,i,s,o,a){let u=Math.abs(o[2])>.3;if(r.livery==="police"&&u&&n>=1&&n<i&&e>r.seams[2]*t-.03&&e<r.seams[0]*t+.03)return a(15921904,y.LIVERY);if(r.bus==="city"){if(u&&n===1)return a(1909286,y.TRIM);if(u&&s>.55&&s<.95&&n<i)return a(1214090,y.LIVERY)}return null}function Vo(r,t,e=0){let n=zo(r),i=n.S,s=n.L,o=n.hw,a=new Ot,u=t!==He?new Ot:null,l=t!==He?new Ot:null,c=t!==He?new Ot:null,h=r.id,f=K(J),d=t===At;u&&Ph(u,n,r,d,e);let x=Uo(n),g=d&&i.belt?new Map:null,p=_h(n,t,g);d&&n.car&&(n.stations=p);let m=p.map(H=>Ci(Bn(n,H,t,g&&g.get(Math.round(H*1e4))||0),H));if(i.lean)for(let H of m)for(let Z of H){let $=n.lean(Z[0],Z[1]);Z[0]+=Z[0]>n.mid?-$:$}let M=(m[0].length+1)/2,_=d&&n.car?[]:null,b=d&&n.car?Fh(n,p,m,M,_):null,S=$r(n,t).length-1,E=H=>{if(n.car)return!1;for(let Z of i.seams||[])if(H>Z*s&&H<Z*s+.012)return!0;return!1},I=H=>!n.car&&i.hood!=null&&H>i.hood*s&&H<i.hood*s+.012||i.boot!=null&&H<i.boot*s&&H>i.boot*s-.012,R=H=>n.bed&&(H>n.bed[0]-.007&&H<n.bed[0]+.001||H>n.bed[1]-.001&&H<n.bed[1]+(i.open?.007:.023)),v=H=>n.bed&&!i.open&&H>n.bed[1]+.001&&H<n.bed[1]+.021,w={col:f,cls:y.PAINT},T=(H,Z)=>(w.col=K(H),w.cls=Z,w),P=i.bumper==="chrome"?gt:i.bumper==="dark"?2763824:null,A=i.bumper==="chrome"?y.CHROME:y.TRIM,C=Math.min(.42,n.x1-(n.wheels.length?n.wheels[0]+n.R:n.mid)-.06),L=Math.min(.42,(n.wheels.length>1?n.wheels[n.wheels.length-1]-n.R:n.mid)-n.x0-.06),O=H=>H>n.x1-C||!i.range&&H<n.x0+L,z=(H,Z)=>H[0]>.55&&Z>n.mid,B=(H,Z)=>H[0]<-.55&&Z<n.mid,N=(H,Z)=>H>x.xC+.02&&H<x.xA-.02&&Z<x.baseW(H)-.015;le(a,m,(H,Z,$,Q)=>{let it=Ge(Z,M),mt=$[0],jt=Math.abs($[2]);if(w.col=f,w.cls=y.PAINT,t===He)return it===0&&Math.abs(Q[1])<.7&&$[1]<n.bottom(mt)+.08?T(et,y.TRIM):z(Q,mt)&&it===1&&jt<o*.55?T(_e,y.TRIM):z(Q,mt)&&it===2&&jt>o*.45?T(14673646,y.GLOW):B(Q,mt)&&it===2&&jt>o*.4?T(12588052,y.GLOW):w;if(t===qt)return it===0?P!=null&&O(mt)?T(P,A):T(et,y.TRIM):n.inBed(mt)&&it>=S+1?i.open?T(vo,y.CABIN):T(yo,y.TRIM):z(Q,mt)&&it<=2&&jt<o*.5&&$[1]<n.yc(mt)-.05?T(_e,y.TRIM):!i.fleet&&h==="police"&&it>=1&&it<=2&&Math.abs(Q[2])>.3&&mt>-.205*s&&mt<.205*s?T(16053490,y.LIVERY):i.fleet&&Lo(i,s,mt,it,4,$[1],Q,T)||w;if(n.inBed(mt)||R(mt)){if(it>=S+2)return i.open?T(vo,y.CABIN):T(yo,y.TRIM);if(it===S+1&&n.car&&!i.open&&n.inBed(mt))return T(1908514,y.TRIM)}if(it<S+1&&(E(mt)||v(mt))&&$[1]>n.bottom(mt)+.02)return T(dn,y.TRIM);if(it>=S+1&&I(mt))return T(dn,y.TRIM);if(i.belt&&it>=S+1&&Q[1]>.3&&N(mt,jt))return T(lh,y.CABIN);if(it===0)return T(et,y.TRIM);if(P!=null&&it===1&&O(mt))return T(P,A);if(it<S&&Math.abs(Q[0])>.5&&$[1]<n.wr+.12){for(let qi of n.wheels)if(Math.abs(Math.abs(mt-qi)-n.R)<.012)return T(Ni,y.TRIM)}return i.skirt&&it===1&&Math.abs(Q[2])>.3?T(et,y.TRIM):i.fleet?Lo(i,s,mt,it,S,$[1],Q,T)||w:h==="police"&&it>=2&&it<=5&&Math.abs(Q[2])>.3&&mt>-.205*s&&mt<.205*s?T(16053490,y.LIVERY):h==="taxi"&&it===3&&Math.abs(Q[2])>.3&&mt>-.205*s&&mt<.205*s?T(1447446,y.LIVERY):w},{crease:t===qt?So:.62,normals:b,normalsLo:_,cull:!!b,diag:!!b}),w.u=0,w.v=0;let G=!!i.open,q=Eo(n,x,t).filter(H=>!G||H>=x.xR1-1e-6).map(H=>Ci(wo(n,x,H,t),H)),Y=(q[0].length+1)/2,F=i.gh,W=(H,Z)=>Z&&H>Z[0]*s&&H<Z[1]*s,tt=d?1:0,at=d?2:0,nt=d?3:1,ht=F.hdr?x.xH:x.xR1,Rt=(H,Z)=>Z>=tt&&Z<=at?!Xr(x,H)&&(W(H,F.side)||W(H,F.rearSide)):Z>nt?H>ht+.005||H<x.xR0-.005&&F.rear:!1,ft={col:K(oh),cls:y.GLASS},yt=Go(i);if(le(a,q,(H,Z,$)=>{let Q=Ge(Z,Y),it=$[0];return w.col=f,w.cls=y.PAINT,G&&Q<nt?null:G&&Q===nt?T(et,y.TRIM):d&&Q===0?i.ghK&&F.side&&it<F.side[0]*s?w:T(i.chrome?gt:et,i.chrome?y.CHROME:y.TRIM):Rt(it,Q)?u&&d?null:T(Mo,y.GLASS):Q>=tt&&Q<=at&&Xr(x,it)?i.bus==="school"?w:T(et,y.TRIM):F.softTop&&(Q>=nt||Q>=tt&&it<F.side[0]*s)?T(1776670,y.TRIM):yt!=null&&Q>nt&&it>x.xR0-.02&&it<x.xR1+.02?T(yt,y.LIVERY):w},{crease:t===qt?So:.62}),G){let H={col:K(et),cls:y.TRIM};le(a,q,(Q,it)=>{let mt=Ge(it,Y);return mt===nt?H:!d&&mt>nt?T(Mo,y.GLASS):null},{flip:!0}),d&&le(u,q,(Q,it)=>Ge(it,Y)>nt?ft:null,{flip:!0});let Z=0,$=0;for(let Q of q[0])Q[2]>Z&&(Z=Q[2],$=Q[1]);D(a,et,y.TRIM,.05,.045,Z*2,x.xR1+.01,Math.max($,x.roofY-.01),0)}if(d&&(le(u,q,(H,Z,$)=>Rt($[0],Ge(Z,Y))?ft:null),i.belt)){let H=Eo(n,x,qt).map($=>Ci(wo(n,x,$,qt),$)),Z=(H[0].length+1)/2;G||Rh(a,H,($,Q)=>Q===0?!Xr(x,$)&&(W($,F.side)||W($,F.rearSide)):Q>1&&($>ht+.005||$<x.xR0-.005&&F.rear),Z),Ah(a,n,x,r)}return t!==He?(yh(a,n,d?n.car?10:8:4,d),d&&!n.car&&Th(a,n,i.fleet?8:10),bh(a,n,p),Sh(a,l,c,n,r,t,e),zh(a,l,c,n,x,r,t),d&&i.rimSpec&&_o(a,n,fn,se,Jr,D)):Vh(a,n,r),{acc:a,glassAcc:u,headAcc:l,tailAcc:c,sh:n,gs:x,xs:p}}function zh(r,t,e,n,i,s,o){let a=n.S,u=n.L,l=s.id,c=o===At;if(c&&l!=="police"){let{wr:h,tw:f,ax:d,az:x}=Xt(s),g=h*Gn,p=l==="ghostwake"?1564875:l==="sports"?13114920:l==="muscle"?14191128:l==="police"?2763824:l==="sedan"?10099746:5593182;for(let m of[d,-d])for(let M of[1,-1]){let _=Math.PI*.62,b=g*.68;D(r,p,y.TRIM,g*.42,g*.22,f*.2,m+Math.cos(_)*b,h+Math.sin(_)*b,M*(x+f*.08),0,0,_-Math.PI/2)}}if(!a.range&&!a.heavy){let h=i.xA-.16;for(let f of[1,-1]){let d=i.baseW(h)+.04,x=i.baseY(h)+.1;if(c){let g=a.fleet&&n.H>1.65,p=a.fleet?g?1.3:1.15:1;D(r,et,y.TRIM,.08,.04,.12,h+.03,x-.03,(d+.02)*f),Ii(r,J,y.PAINT,.15*p,g?.19:.1*p,.21*p,h,x+(g?.03:0),(d+.11*p)*f,a.fleet?6:7),D(r,gt,y.CHROME,.01,g?.15:.075*p,.16*p,h-.075*p,x+(g?.03:0),(d+.115*p)*f)}else D(r,J,y.PAINT,.11,.085,.3,h,x-.03,(d+.02)*f,0,f*.22,0)}}if(!c){if(l==="taxi"&&!a.fleet&&D(r,15919280,y.GLOW,.5,.17,.26,-.08*u,i.roofY+i.crown+.12,0),a.wing){let h=n.x0+.2,f=n.top(h)+.17;D(r,et,y.TRIM,.3,.035,n.W*.92,h,f,0,0,0,.12);for(let d of[1,-1])D(r,et,y.TRIM,.08,.17,.03,h+.04,f-.085,d*n.hw*.62)}if(a.pushBar&&D(r,et,y.TRIM,.06,.62,.86,Math.max(n.x1+.1,n.L/2+.09),.55,0),a.open){let h=(i.xA+i.xC)/2,f=i.baseY(h),d=i.baseW(h)-.06,x=a.floor*n.H,g=Bo(n,i);for(let p of[g,Math.max(i.xC+.4,g-.85)])for(let m of[1,-1])D(r,Li,y.CABIN,.14,f+.12-x,.46,p,(f+.12+x)/2+.04,m*d*.46,0,0,.14),D(r,Li,y.CABIN,.11,.16,.24,p-.05,f+.25,m*d*.46)}if(a.fins)for(let h of[1,-1]){let f=n.x0+.45;r.geo(new It(.02,.09,.5,3,1),J,y.PAINT,_t(f,n.top(f)+.1,h*n.planW(f)*.62,0,Math.PI/4,1.15,1,1,.35))}if(a.humps&&D(r,J,y.PAINT,.8,.14,.9,i.xC-.35,n.top(i.xC-.35)+.02,0),a.rack&&D(r,et,y.TRIM,i.xR1-i.xR0-.2,.06,i.baseW(0)*1.6,(i.xR0+i.xR1)/2,i.roofY+i.crown+.07,0),a.spare){let{wr:h,tw:f}=Xt(s);r.geo(new It(h*.95,h*.95,f*.9,8,1),1447447,y.RUBBER,_t(n.x0+n.lean(n.x0+.05,1)-f*.5,n.yc(n.x0+.2)-.05,0,0,0,Math.PI/2))}l==="van"&&!a.fleet&&D(r,et,y.TRIM,2.6,.08,n.hw*1.45,-.12*u,i.roofY+i.crown+.07,0),l==="truck"&&!a.fleet&&Fo(r,e,n,s,!1),No(r,t,e,n,i,s,!1);return}No(r,t,e,n,i,s,!0),n.car&&Oh(r,n,i);for(let h of a.seams||[]){let f=h*u-.12;if(f<n.x0+.4||f>n.x1-.6)continue;let d=n.car&&n.carCrease.length?n.carSide[n.carCrease[n.carCrease.length-1]][0]:-1;for(let x of[1,-1]){let g=d>.5?n.sill(f)+(n.yc(f)-n.sill(f))*d-.045:n.yc(f)-.07,p=ue(n,f,g);D(r,gt,y.CHROME,.14,.022,.016,f,g,((p>0?p:n.planW(f))+.002)*x)}}if(!a.range||l==="truck"||a.fleet){let h=i.xA-.06,f=i.baseY(h)+.05;for(let d of[.18,-.32])D(r,dn,y.TRIM,.02,.015,n.hw*.55,h,f,d*n.hw*.9,0,.12,0)}if(a.exhaust){let h=Zr(n,!1),f=Math.max(h.yb+.055,h.yb+.15*(h.yt-h.yb)),d=a.exhaust.n===2?[a.exhaust.z,-a.exhaust.z]:[-a.exhaust.z];for(let x of d){let g=x*n.hw*2,p=0;for(let M of[-.04,0,.04])p=Math.max(p,Qr(n,h.ox,f+M,Math.abs(g)+.04,-1,0));let m=h.ox-p+.05;for(let M of l==="sports"||l==="ghostwake"?[-.055,.055]:[0])Un(r,gt,y.CHROME,.04,.14,m,f,g+M,a.fleet?8:10,!0),a.fleet?r.geo(new ae(.035,8),328965,y.TRIM,_t(m-.04,f,g+M,0,-Math.PI/2,0)):Un(r,328965,y.TRIM,.033,.02,m+.02,f,g+M,10)}}if(a.wing){let h=n.x0+.2,f=n.top(h)+.17;D(r,et,y.TRIM,.3,.035,n.W*.92,h,f,0,0,0,.12);for(let d of[1,-1])D(r,et,y.TRIM,.08,.17,.03,h+.04,f-.085,d*n.hw*.62),D(r,et,y.TRIM,.32,.12,.012,h,f+.02,d*n.W*.46)}if(a.ducktail){let h=n.x0+.1;D(r,J,y.PAINT,.12,.045,n.W*.86,h,n.top(h)+.015,0,0,0,.25)}if(l==="ghostwake"){let h=(f,d,x)=>{for(let g=f;g<d;g+=.28){let p=x(g+.14)+.004,m=x(g+.28)-x(g);for(let M of[1,-1])D(r,724238,y.TRIM,.3,.012,.15,g+.14,p,M*.11,0,0,Math.atan2(m,.28))}};h(i.xA+.05,n.x1-.3,n.top),h(n.x0+.1,i.xR0-.15,n.top),D(r,724238,y.TRIM,Math.max(.4,i.xR1-i.xR0),.012,i.baseW(i.xR0)*1.5,(i.xR0+i.xR1)/2,i.roofY+i.crown*.8+.006,0)}if(a.roofSpoiler){let h=i.xR0-.02,f=i.baseW(h)-a.gh.tumble*(i.roofY-i.baseY(h));D(r,J,y.PAINT,.24,.035,f*1.9,h-.04,i.roof(h)+i.crown*.5,0,0,0,.1)}if(a.scoop){let h=.27*u,f=n.top(h);r.geo(new Nt(.7,.09,.62),J,y.PAINT,_t(h,f+.02,0,0,0,-.03)),D(r,_e,y.TRIM,.02,.06,.5,h+.352,f+.03,0)}if(a.lip||a.wingLip){let h=n.x0+.09,f=h+n.lean(h,n.top(h));D(r,J,y.PAINT,.1,.022,n.planW(h)*1.5,f,n.top(h)+.008,0,0,0,.18)}if(a.belt&&!a.heavy&&!a.open){let h=i.xR0+.06;r.geo(new Rn(.035,.07,4,1),et,y.TRIM,_t(h,i.roof(h)+i.crown+.025,0,0,Math.PI/4,.45,1.6,1,.5))}if(a.pushBar){let h=Math.max(n.x1+.1,n.L/2+.09);for(let f of[.32,-.32])D(r,et,y.TRIM,.06,.62,.07,h,.55,f);for(let f of[.34,.8])D(r,et,y.TRIM,.05,.07,.86,h+.01,f,0);for(let f of[.32,-.32])D(r,et,y.TRIM,.16,.05,.05,h-.09,.42,f);Ii(r,gt,y.CHROME,.12,.1,.1,i.xA-.1,i.baseY(i.xA-.1)+.14,-(i.baseW(i.xA-.1)+.08),6)}if(a.fins)for(let h of[1,-1]){let f=n.x0+.45,d=h*n.planW(f)*.62;r.geo(new It(.02,.09,.5,4,1),J,y.PAINT,_t(f,n.top(f)+.1,d,0,Math.PI/4,1.15,1,1,.35))}if(a.humps)for(let h of[1,-1]){let f=i.xC-.35;Ii(r,J,y.PAINT,.9,.22,.42,f,n.top(f)-.03,h*.38,8)}if(a.rack){let h=i.roofY+i.crown+.06,f=i.xR0+.1,d=i.xR1-.1;for(let x of[1,-1])D(r,et,y.TRIM,d-f,.04,.05,(f+d)/2,h,x*i.baseW(0)*.78);for(let x=0;x<4;x++)D(r,et,y.TRIM,.05,.035,i.baseW(0)*1.6,f+(d-f)*(x+.5)/4,h+.02,0)}if(a.spare){let{wr:h,tw:f}=Xt(s),d=n.x0+n.lean(n.x0+.05,1)-f*.5;r.geo(new It(h*.95,h*.95,f*.9,12,1),1447447,y.RUBBER,_t(d,n.yc(n.x0+.2)-.05,0,0,0,Math.PI/2)),r.geo(new ae(h*.6,10),4869458,y.ALLOY,_t(d-f*.46,n.yc(n.x0+.2)-.05,0,0,-Math.PI/2,0))}if(l==="pickup"&&!a.fleet){let h=n.bed[1]-.12,f=n.top(h);for(let d of[1,-1])D(r,et,y.TRIM,.07,.36,.07,h,f+.18,d*(n.hw-.12));D(r,et,y.TRIM,.07,.07,n.W-.2,h,f+.36,0),D(r,et,y.TRIM,.015,.05,.26,n.x0-.002,n.top(n.x0)-.12,0);for(let d of[1,-1])D(r,gt,y.CHROME,1.3,.05,.1,.02*u,n.bottom(0)-.05,d*(n.hw-.02))}if(l==="van"&&!a.fleet){for(let h of[1,-1])D(r,et,y.TRIM,2,.03,.02,-.06*u,i.baseY(-.06*u)+.02,(i.baseW(-.06*u)+.01)*h);for(let h of[1,-1])D(r,et,y.TRIM,2.6,.04,.05,-.12*u,i.roofY+i.crown+.05,h*n.hw*.7);for(let h of[-.35,-.12,.1])D(r,et,y.TRIM,.05,.04,n.hw*1.45,h*u,i.roofY+i.crown+.08,0)}if(l==="taxi"&&!a.fleet){let h=-.08*u,f=i.roofY+i.crown;D(r,et,y.TRIM,.56,.04,.3,h,f+.02,0),t.geo(new Nt(.5,.17,.26),J,0,_t(h,f+.12,0),(2+.5)/8,.5)}l==="truck"&&!a.fleet&&Fo(r,e,n,s,!0)}function fn(r,t,e,n=.0045,i=.0025,s=dn,o=y.TRIM){let a=K(s),u=[];for(let l=0;l<t.length;l++){let c=t[Math.max(0,l-1)],h=t[Math.min(t.length-1,l+1)],f=h[0]-c[0],d=h[1]-c[1],x=h[2]-c[2],g=Math.hypot(f,d,x)||1;f/=g,d/=g,x/=g;let p=e[l],m=d*p[2]-x*p[1],M=x*p[0]-f*p[2],_=f*p[1]-d*p[0],b=Math.hypot(m,M,_)||1;m*=n/b,M*=n/b,_*=n/b;let S=t[l],E=S[0]+p[0]*i,I=S[1]+p[1]*i,R=S[2]+p[2]*i;u.push(r.vert(E-m,I-M,R-_,p[0],p[1],p[2],a,o),r.vert(E+m,I+M,R+_,p[0],p[1],p[2],a,o))}for(let l=0;l+1<t.length;l++){let c=u[l*2],h=u[l*2+1],f=u[l*2+3],d=u[l*2+2];r.tri(c,h,f),r.tri(c,f,d)}}function Jr(r,t,e){let i=(se(r,t+.01,e)-se(r,t-.01,e))/.02,s=(se(r,t,Math.abs(e)+.01)-se(r,t,Math.abs(e)-.01))/(2*.01)*Math.sign(e||1),o=Math.hypot(i,1,s);return[-i/o,1/o,-s/o]}function Oh(r,t,e){let n=t.S,i=t.L,s=$r(t,At).length-1;for(let a of n.seams||[]){let u=a*i+.006;if(u<t.x0+.3||u>t.x1-.3)continue;let l=Bn(t,u,At);for(let c of[1,-1]){let h=[],f=[];for(let d=1;d<=s;d++){let[x,g]=l[d];if(g<t.bottom(u)+.03)continue;let p=l[d-1],m=l[Math.min(s,d+1)],M=m[1]-p[1],_=-(m[0]-p[0]),b=Math.hypot(M,_)||1;M/=b,_/=b,h.push([u,g,c*x]),f.push([0,_,c*M])}h.length>1&&fn(r,h,f)}}let o=(a,u,l)=>{let h=[],f=[],d=t.deckW(a)*l;for(let x=0;x<=6;x++){let g=-d+2*d*x/6;h.push([a,se(t,a,g),g]),f.push(Jr(t,a,g))}fn(r,h,f);for(let x of[1,-1]){let g=[],p=[];for(let M=0;M<=6;M++){let _=a+(u-a)*M/6,b=x*t.deckW(_)*l,S=se(t,_,b),E=t.lean(_,S);g.push([_+(_>t.mid?-E:E),S,b]),p.push(Jr(t,_,b))}fn(r,g,p)}};n.hood!=null&&o(Math.max(n.hood*i,e.xA+.06),t.x1-.14,.9),n.boot!=null&&o(Math.min(n.boot*i,e.xC-.06),t.x0+.12,.9)}function No(r,t,e,n,i,s,o){let a=n.S;if(a.fleet&&Hh(r,t,e,n,i,s,o),a.steps){let u=-n.wheels[0]+n.R+.08,l=n.wheels[0]-n.R-.08,c=l-u,h=n.bottom((u+l)/2)-.04;for(let f of[1,-1]){let d=f*(n.planW(0)-.08);D(r,o?2829617:et,y.TRIM,c,.045,.16,(u+l)/2,h,d),o&&fn(r,[[u,h+.024,f*(n.planW(0)-.01)],[l,h+.024,f*(n.planW(0)-.01)]],[[0,1,0],[0,1,0]],.012,0,gt,y.CHROME)}}if(a.rails){let u=i.xR0+.15,l=i.xR1-.12,c=i.roofY+i.crown*.5+.034,h=(i.baseW(0)-a.gh.tumble*(i.roofY-i.baseY(0)))*.8;for(let f of[1,-1])if(D(r,et,y.TRIM,l-u,.035,.045,(u+l)/2,c,f*h),o)for(let d of[u+.05,l-.05])D(r,et,y.TRIM,.08,.05,.05,d,c-.03,f*h)}if(o&&a.fleet&&a.cargo&&a.seams&&a.seams.length>2){let u=a.seams[2]*n.L,l=.75,c=u-l/2,h=n.yc(c)-.06;fn(r,[[u-l,h,ue(n,u-l,h)],[u,h,ue(n,u,h)]],[[0,0,1],[0,0,1]],.014,.004,2763824)}if(a.clad&&o){let c=K(2500651);for(let h of n.wheels)for(let f of[1,-1]){let d=[],x=(p,m,M,_,b=p,S=m)=>{let E=ue(n,b,S),I=ue(n,M,_);E<0||I<0||d.push([r.vert(p,m,f*(E+.007),0,.2,f*.98,c,y.TRIM),r.vert(M,_,f*(I+.007),0,.2,f*.98,c,y.TRIM)])},g=p=>n.sill(p)+.03;x(h+n.R-.01,g(h+n.R),h+n.R+.06,g(h+n.R+.06),h+n.R+.006);for(let p=0;p<=10;p++){let m=p/10*Math.PI,M=Math.cos(m),_=Math.sin(m),b=n.R-.01,S=n.R+.004;x(h+b*M,n.wr+b*_,h+(n.R+.06)*M,n.wr+(n.R+.06)*_,h+S*M,n.wr+S*_+.002)}x(h-n.R+.01,g(h-n.R),h-n.R-.06,g(h-n.R-.06),h-n.R-.006);for(let p=0;p+1<d.length;p++){let[m,M]=d[p],[_,b]=d[p+1];f>0?(r.tri(m,M,b),r.tri(m,b,_)):(r.tri(m,b,M),r.tri(m,_,b))}}}a.tailgate&&o&&(D(r,et,y.TRIM,.02,.05,.3,n.x0-.002,n.top(n.x0)-.13,0),D(r,et,y.TRIM,.07,.025,n.W-.16,n.x0+.05,n.top(n.x0+.05)+.012,0))}function Wt(r,t,e,n,i,s,o,a,u,l=0){let c=(n+i)/2,h=(i-n)/2;o=Math.min(o,h*.9,s*.9,(e-t)*.45);let f=m=>{let M=Math.max(.001,h-m),_=Math.max(.001,s-m),b=Math.max(.001,o-m*.5),S=[];for(let[E,I,R]of[[1,1,0],[1,-1,1],[-1,-1,2],[-1,1,3]])for(let v=0;v<=a;v++){let w=(R+v/a)*Math.PI/2;S.push([c+E*(M-b)+Math.sin(w)*b,I*(_-b)+Math.cos(w)*b])}return S.push(S[0]),S},d=a>1?[[0,o],[o*.3,o*.29],[o,0]]:[[0,o*.6],[o,0]],x=[];for(let[m,M]of d)x.push([t+m,M]);for(let m=d.length-1;m>=0;m--)x.push([e-d[m][0],d[m][1]]);let g=x.map(([m,M])=>f(M).map(([_,b])=>[m,_,b+l]));pn(r,g,u,m=>[m[0]-(t+e)/2,m[1]-c,m[2]-l],{crease:.55});let p=[0,0,0];for(let[m,M]of[[g[0],-1],[g[g.length-1],1]]){p[0]=M;let _=u([m[0][0],c,l],p);if(!_)continue;let b=r.vert(m[0][0],c,l,M,0,0,_.col,_.cls);for(let S=0;S<m.length-1;S++){let E=r.vert(m[S][0],m[S][1],m[S][2],M,0,0,_.col,_.cls),I=r.vert(m[S+1][0],m[S+1][1],m[S+1][2],M,0,0,_.col,_.cls);M>0?r.tri(b,I,E):r.tri(b,E,I)}}}var Me=(r,t)=>{let e={col:K(r),cls:t};return()=>e};function Pi(r,t,e,n,i,s,o,a,u,l){let c=mo(e),h=c.half?t:r;if(!h)return;let f=a,d=-o,x=K(J),g=[[-1,-1,c.u0,c.v0],[1,-1,c.u1,c.v0],[1,1,c.u1,c.v1],[-1,1,c.u0,c.v1]].map(([p,m,M,_])=>h.vert(n+f*p*u/2,i+m*l/2,s+d*p*u/2,o,0,a,x,0,M,_));h.tri(g[0],g[1],g[2]),h.tri(g[0],g[2],g[3])}function Do(r,t,e,n){let i=K(J),s=[];for(let[o,a,u,l]of[[-.15,-.075,0,0],[.15,-.075,1,0],[.15,.075,1,1],[-.15,.075,0,1]])s.push(r.vert(t,e+a,n-o,-1,0,0,i,0,.625+(1-u)*.375,.25+l*.5));Uh(r,s)}function Uh(r,t){r.tri(t[0],t[2],t[1]),r.tri(t[0],t[3],t[2])}function re(r,t,e,n,i,s,o,a){r&&r.geo(new Nt(e,n,i),J,0,_t(s,o,a),(t+.5)/8,.5)}function kh(r,t,e,n,i,s,o){let a=o?14:8;r.geo(new It(e,e,n,a,1,!1),1381654,y.RUBBER,_t(t,e,i,Math.PI/2,0,0)),r.geo(new ae(e*.62,o?10:6),9080468,y.ALLOY,_t(t,e,i+s*(n/2+.004),0,s>0?0:Math.PI,0))}function Bh(r,t,e,n,i,s,o,a){r.geo(new It(i+.1,i+.1,o,a?12:6,1,!0,-Math.PI/2,Math.PI),t,e,_t(n,i,s,Math.PI/2,0,0))}function De(r,t,e){let n=e?r.xR1:r.xC,i=e?r.xA:r.xR0;for(let s=0;s<30;s++){let o=(n+i)/2,a=r.roof(o)>t;e===a?n=o:i=o}return(n+i)/2}function Hh(r,t,e,n,i,s,o){let a=n.S,u=n.L,l=n.H,c=n.hw,{wr:h,tw:f,ax:d,az:x}=Xt(s),g=i.roofY+i.crown,p=Me(et,y.TRIM);if(a.dome){let m=(i.xA+n.x1)/2-.05;Ii(r,J,y.PAINT,1.15,.075,.62,m,n.top(m)-.014,0,o?12:6)}if(a.sign==="taxi"){let m=(i.xR0+i.xR1)/2-.08,M=g-.005;D(r,et,y.TRIM,.3,.045,.68,m,M+.022,0),o?Wt(r,m-.12,m+.12,M+.04,M+.25,.4,.05,1,Me(16181680,y.LIVERY)):D(r,16181680,y.LIVERY,.24,.21,.8,m,M+.145,0);for(let _ of[1,-1])Pi(t,e,"taxi",m+_*.123,M+.145,0,_,0,.5,.14);if(o){let _=a.seams[2]*u+.05,b=a.seams[0]*u-.05,S=.12,E=Math.floor((b-_)/S),I=n.yc(0)-.2,R=[K(1315860),K(15921904)];for(let v of[1,-1])for(let w=0;w<E;w++)for(let T=0;T<1;T++){let P=_+w*S,A=P+S,C=I+T*S,L=C+S*.8,O=R[(w+T)%2],z=[[P,C],[A,C],[A,L],[P,L]].map(([B,N])=>{let G=ue(n,B,N);return r.vert(B,N,v*((G>0?G:n.planW(B))+.006),0,0,v,O,y.LIVERY)});v>0?(r.tri(z[0],z[1],z[2]),r.tri(z[0],z[2],z[3])):(r.tri(z[0],z[2],z[1]),r.tri(z[0],z[3],z[2]))}}}if(a.sideIntake){let m=-d+n.R+.03,M=a.seams[1]*u-.03,_=K(789774),b=4;for(let S of[1,-1]){let E=[];for(let I=0;I<=b;I++){let R=I/b,v=M+(m-M)*R,w=n.yc(v);for(let T of[w-.15-.15*R*R,w-.12+.03*R]){let P=ue(n,v,T);E.push(r.vert(v,T,S*((P>0?P:n.planW(v))+(o?.014:.03)),0,0,S,_,y.TRIM))}}for(let I=0;I<b;I++){let R=E[I*2],v=E[I*2+1],w=E[I*2+3],T=E[I*2+2];S>0?(r.tri(R,v,w),r.tri(R,w,T)):(r.tri(R,w,v),r.tri(R,T,w))}}}if(a.gh.louver&&o)for(let m=1;m<=4;m++){let M=i.xC+(i.xR0-i.xC)*m/5,_=i.roof(M),b=i.roof(M+.05)-i.roof(M-.05),S=(i.baseW(M)-a.gh.tumble*(_-i.baseY(M)))*.78;D(r,et,y.TRIM,.05,.014,S*2,M,_+.012,0,0,0,Math.atan2(b,.1))}if(a.slider&&o){let m=a.gh.posts[1][1]*u-.05,M=a.gh.posts[0][0]*u-.05;for(let _ of[1,-1]){let b=(m+M)/2;D(r,et,y.TRIM,M-m,.025,.02,b,i.baseY(b)-.01,_*(n.deckW(b)+.006))}}if(a.cargo&&!a.heavy){let m=i.roofY-.42,M=De(i,m,!1)-.008;for(let _ of[1,-1])D(r,1581098,y.TRIM,.012,.42,c*.78,M,m,_*c*.46);if(o){let _=i.baseY(i.xC)+.04;D(r,dn,y.TRIM,.014,i.roofY-.1-_,.012,De(i,(i.roofY+_)/2,!1)-.01,(i.roofY-.1+_)/2,0);for(let b of[1,-1])D(r,gt,y.CHROME,.03,.04,.16,M,m-.42,b*.12)}}if(a.heavy){let m=a.bus?2:5,M=a.bus?De(i,i.roofY-.06,!0)+.02:i.xR1+.04;for(let S=0;S<m;S++){let E=a.bus?(S?1:-1)*(c-.2):(S-2)*.16;re(t,3,.05,.05,.09,M,a.bus?i.roofY-.06:g+.02,E)}let _=a.bus?n.x1+.15:i.xA-.2,b=a.bus?2.05:i.baseY(i.xA)+.45;for(let S of[1,-1]){let E=a.bus?S*(c-.15):S*(i.baseW(i.xA-.2)+.02),I=S*(c+.2);D(r,et,y.TRIM,.04,.04,Math.abs(I-E)+.04,a.bus?(_+n.x1-.1)/2:_,b+.18,(E+I)/2),a.bus&&D(r,et,y.TRIM,.3,.04,.04,(_+n.x1-.1)/2,b+.18,E),Wt(r,_-.05,_+.05,b-.25,b+.25,.1,.03,1,p,I),o&&D(r,gt,y.CHROME,.01,.42,.16,_-.055,b,S*(c+.2))}}if(a.heavy&&!a.bus){let m=n.x1;if(Wt(r,m-.18,m+.06,.42,.74,c*.99,.05,o?2:1,Me(gt,y.CHROME)),o)for(let M of[1,-1]){let _=(a.seams[0]+a.seams[1])*u/2;D(r,2763566,y.TRIM,.5,.04,.24,_,.62,M*(c-.1)),D(r,2763566,y.TRIM,.5,.04,.2,_,.95,M*(c-.06))}}if(a.box){let m=a.box.x0*u,M=a.box.x1*u,_=a.box.y0,b=a.box.y1*l,S={col:K(15790316),cls:y.LIVERY},E={col:K(12172996),cls:y.ALLOY},I={col:K(2763565),cls:y.TRIM};Wt(r,m,M,_,b,c,.06,o?2:1,(R,v)=>v[0]<-.9?E:v[1]<-.9?I:S);for(let R of[1,-1])D(r,1842205,y.TRIM,M-m+.6,.22,.1,(m+M+.6)/2,_-.15,R*.46);Wt(r,m-.03,m+.12,.42,.58,c*.92,.03,1,p);for(let R of[1,-1])Bh(r,1842205,y.TRIM,-d,h,R*x,f+.18,o),o&&D(r,1842205,y.TRIM,.02,.4,f+.12,-d-h-.18,h+.05,R*x);for(let R of[1,-1]){let v=R*(c-.25);re(e,R>0?3:0,.04,.14,.22,m-.035,.74,v),re(e,1,.04,.1,.1,m-.035,.74,v-R*.18),re(e,2,.04,.1,.1,m-.035,.74,v+R*.17),re(e,R>0?3:0,.03,.07,.1,m-.01,b-.12,R*(c-.12)),re(t,3,.03,.07,.1,M+.01,b-.12,R*(c-.12))}if(e&&Do(e,m-.04,.74,0),o){let R=c*2-.24;for(let v=_+.25;v<b-.1;v+=.26)D(r,9409690,y.ALLOY,.012,.018,R,m-.006,v,0);for(let v of[1,-1])D(r,10133156,y.CHROME,.04,b-_-.1,.1,m+.01,(_+b)/2,v*(c-.07));D(r,10133156,y.CHROME,.04,.12,R,m+.01,b-.08,0),D(r,2763566,y.TRIM,.04,.05,.3,m-.02,_+.2,0);for(let v of[1,-1]){for(let w=m+.6;w<M-.3;w+=.62)D(r,13816526,y.LIVERY,.05,b-_-.14,.012,w,(_+b)/2,v*(c+.004));D(r,12567496,y.CHROME,M-m-.1,.06,.016,(m+M)/2,_+.05,v*(c+.006))}Un(r,12106946,y.CHROME,.24,.9,M+.1-.9,.7,-(c-.35),12)}}if(a.frame){let m=-u/2,M=n.x0;for(let S of[1,-1])D(r,1842205,y.TRIM,M-m+.4,.26,.12,(M+m+.4)/2,.98,S*.44);let _=-d-.55;Wt(r,_-.65,_+.65,1.1,1.24,1.05,.05,o?2:1,Me(2895152,y.TRIM)),o&&r.geo(new It(.55,.55,.05,16,1),3816254,y.TRIM,_t(_,1.26,0));let b=-d-1.08;for(let S of[1,-1])kh(r,b,h,f,S*x,S,o),Wt(r,b-h-.12,-d+h+.12,h*2+.12,h*2+.17,(f+.16)/2,.02,1,p,S*x),D(r,1118482,y.TRIM,.02,.55,f+.1,b-h-.18,.5,S*x),r.geo(new It(.085,.085,l+.4-1.2,o?12:6,1,!0),gt,y.CHROME,_t(M-.14,(l+.4+1.2)/2,S*(c-.16))),Un(r,13159634,y.CHROME,.3,1.3,(M+n.wheels[0]-n.R)/2,.75,S*(c-.3),o?14:8),re(e,S>0?3:0,.04,.14,.2,m-.02,.86,S*(c-.3)),re(e,2,.04,.1,.1,m-.02,.86,S*(c-.12));Wt(r,m,m+.14,.78,.94,c*.8,.03,1,p),e&&Do(e,m-.03,.62,0),D(r,et,y.TRIM,.04,.1,.34,m+.02,.62,0),Wt(r,M+.1,i.xR1-.1,g-.02,g+.12,i.baseW(0)-.08,.06,o?2:1,Me(J,y.PAINT))}a.bus&&Gh(r,t,e,n,i,s,o)}function Gh(r,t,e,n,i,s,o){let a=n.S,u=n.L,l=n.hw,{ax:c}=Xt(s),h=a.bus==="school",f=n.R,d=_=>n.planW(_)+.004,x=h?1184532:3816770;Wt(r,n.x1-.12,n.x1+.1,.3,.62,l*.98,.06,o?2:1,Me(x,y.TRIM)),Wt(r,n.x0-.1,n.x0+.12,.3,.62,l*.98,.06,o?2:1,Me(x,y.TRIM));let g=i.roofY-(a.gh.hdr||.3)*.5,p=De(i,g,!0)+.012,m=De(i,g,!1)-.012;if(h){for(let[v,w]of[[p,1],[m,-1]]){D(r,1315860,y.TRIM,.01,.27,1.72,v-w*.006,g,0),Pi(t,e,"school",v,g,w*.27,w,0,1,.19),Pi(t,e,"bus",v,g,-w*.53,w,0,.51,.19);for(let T of[1,-1]){let P=w>0?t:null;re(P||e,P?3:2,.06,.17,.17,v,g,T*.98),re(e,T>0?3:0,.06,.17,.17,v+w*.001,g,T*(l-.1))}}let _=[[n.x0+.3,-c-f-.06],[-c+f+.06,c-f-.06],[c+f+.06,n.x1-.3]];for(let v of[1,-1]){if(o)for(let w of[.62,.98])for(let[T,P]of _)D(r,1118482,y.TRIM,P-T,.05,.03,(T+P)/2,w,v*d((T+P)/2));D(r,1118482,y.TRIM,n.x1-n.x0-.7,.05,.03,(n.x1+n.x0)/2,1.33,v*d(0))}let b=c+f+.45,S=1.42,E=-(d(b)+.05);r.geo(new ae(.24,8),12849692,y.LIVERY,_t(b,S,E,0,Math.PI,Math.PI/8)),r.geo(new ae(.265,8),16053492,y.LIVERY,_t(b,S,E+.004,0,Math.PI,Math.PI/8)),Pi(t,e,"stop",b,S,E-.004,0,-1,.33,.1),D(r,2763566,y.TRIM,.3,.06,.04,b+.3,S,E+.02);let I=i.baseY(i.xC)+.5,R=De(i,I,!1)-.006;D(r,1712683,y.TRIM,.01,.62,.62,R,I+.1,0);for(let v of[1,-1])D(r,1712683,y.TRIM,.01,.6,.55,R,I+.1,v*.82);D(r,789517,y.TRIM,.012,i.roofY-i.baseY(i.xC)-.3,.012,R-.001,(i.roofY+i.baseY(i.xC))/2-.1,.4)}else{D(r,1118740,y.TRIM,.012,.3,1.9,p-.004,g,0),re(t,3,.012,.13,1.6,p+.004,g,0),D(r,1118740,y.TRIM,.012,.22,.9,m-.004,g,0);let _=i.baseY(i.xC)+.7;D(r,1712683,y.TRIM,.01,.55,l*1.5,De(i,_,!1)-.006,_,0),D(r,1908256,y.TRIM,.02,.45,l*1.4,n.x0+.02,.9,0);let b=i.roofY+i.crown;if(Wt(r,-.32*u,-.08*u,b-.05,b+.24,l*.75,.1,o?2:1,Me(15263972,y.LIVERY)),Wt(r,.05*u,.22*u,b-.05,b+.16,l*.6,.08,o?2:1,Me(15263972,y.LIVERY)),o){let S=n.x1+.16;for(let E of[-.4,.4])D(r,2763566,y.TRIM,.04,.5,.04,S,.85,E);for(let E of[.62,1.08])D(r,2763566,y.TRIM,.04,.04,.84,S,E,0)}}if(h&&!o){let _=K(J);for(let[b,S]of i.posts){let E=(b+S)/2,I=i.baseY(E)+.02,R=i.roof(E)-a.gh.rail,v=i.baseW(E)+.008;for(let w of[1,-1]){let T=[[b,I],[S,I],[S,R],[b,R]].map(([P,A])=>r.vert(P,A,w*v,0,0,w,_,y.PAINT));w>0?(r.tri(T[0],T[1],T[2]),r.tri(T[0],T[2],T[3])):(r.tri(T[0],T[2],T[1]),r.tri(T[0],T[3],T[2]))}}}let M=h?[[c+f+.1,n.x1-.55]]:[[c+f+.12,n.x1-.45],[-.06*u,.06*u]];for(let[_,b]of M){let S=i.baseY((_+b)/2)+.75,E=n.bottom((_+b)/2)+.06,I=d((_+b)/2)+.004;D(r,1581098,y.TRIM,b-_,S-E,.012,(_+b)/2,(S+E)/2,I),o&&D(r,h?1118482:10133156,h?y.TRIM:y.CHROME,.04,S-E,.016,(_+b)/2,(S+E)/2,I+.002)}}function Fo(r,t,e,n,i){let s=e.L,o=e.W,a=e.H,u=-s/2,l=e.x0-.12,c=1.08,h=a,f=l-u,d=o*.995;D(r,15329506,y.LIVERY,f,h-c,d,u+f/2,(c+h)/2,0);for(let _ of[1,-1])D(r,1710618,y.TRIM,s*.9,.26,.12,-.02*s,.78,_*.45);D(r,1710618,y.TRIM,.14,.18,o*.96,u+.12,.55,0);let x=n.wheelBase/2,{wr:g,tw:p,az:m}=Xt(n);for(let _ of[1,-1])D(r,1315860,y.TRIM,g*2.6,.05,p+.16,-x,g*2+.08,_*m);let M=e.x0+.5;if(r.geo(new Nt(1,.3,o*.86),J,y.PAINT,_t(M+.2,a*.88+.12,0,0,0,.18)),!!i){for(let _ of[1,-1]){for(let b=0;b<=8;b++){let S=u+.05+(f-.1)*(b/8);D(r,12434614,y.TRIM,.05,h-c-.04,.012,S,(c+h)/2,_*(d/2+.004))}D(r,10132118,y.CHROME,f,.08,.02,u+f/2,c+.04,_*(d/2+.006)),D(r,10132118,y.CHROME,f,.06,.02,u+f/2,h-.03,_*(d/2+.006))}D(r,14013646,y.LIVERY,.02,h-c-.1,d-.12,u-.01,(c+h)/2,0),D(r,dn,y.TRIM,.025,h-c-.1,.02,u-.012,(c+h)/2,0);for(let _ of[1,-1]){D(r,gt,y.CHROME,.03,1.5,.04,u-.03,(c+h)/2,_*.18);for(let b of[c+.35,h-.35])D(r,et,y.TRIM,.03,.06,.14,u-.02,b,_*(d/2-.1))}for(let _ of[1,-1])D(r,1315860,y.TRIM,.03,.4,p+.1,-x-g*1.25,g*1.6,_*m),Un(r,12106946,y.CHROME,.26,1.1,.4,.62,_*(o/2-.42),12),D(r,2763306,y.TRIM,1.8,.06,.04,-.8,.55,_*(o/2-.08));D(r,et,y.TRIM,.22,.05,o*.84,e.x1-.1,a*.88-.04,0,0,0,-.15);for(let _ of[1,-1]){let b=e.x1-.35,S=2.1;D(r,et,y.TRIM,.04,.04,.32,b,S,_*(o/2+.12)),D(r,et,y.TRIM,.07,.42,.18,b-.02,S-.05,_*(o/2+.3)),D(r,gt,y.CHROME,.01,.38,.15,b-.06,S-.05,_*(o/2+.3)),D(r,2763306,y.TRIM,.5,.04,.22,e.x1-.85,.62,_*(o/2-.08))}for(let _ of[1,-1]){let b=_*(o/2-.22);t.geo(new Nt(.04,.12,.2),J,0,_t(u+.04,.55,b),(_>0?3.5:.5)/8,.5),t.geo(new Nt(.04,.1,.1),J,0,_t(u+.04,.55,b-_*.17),1.5/8,.5),t.geo(new Nt(.04,.1,.1),J,0,_t(u+.04,.55,b+_*.16),2.5/8,.5),t.geo(new Nt(.03,.06,.08),J,0,_t(u-.02,a-.08,_*(o/2-.08)),.5/8,.5)}}}function Vh(r,t,e){let{wr:n,tw:i,ax:s,az:o}=Xt(e);for(let a of[s,-s])for(let u of[1,-1])r.geo(new It(n,n,i,10,1,!1),1381654,y.RUBBER,_t(a,n,u*o,Math.PI/2,0,0)),r.geo(new ae(n*Gn,8),10133156,y.ALLOY,_t(a,n,u*(o+i/2+.003),0,u>0?0:Math.PI,0));if(e.body!=="truck"){let a=t.x0+.03,u=t.yc(t.x0+.1)-.06;for(let l of[1,-1])D(r,13637656,y.GLOW,.06,.1,t.W*.22,a,u,l*t.hw*.66)}else D(r,15329506,y.LIVERY,t.L/2+t.x0-.12,t.H-1.08,t.W,(-t.L/2+t.x0-.12)/2,(t.H+1.08)/2,0);e.id==="taxi"&&D(r,15919280,y.GLOW,.5,.17,.26,-.08*t.L,t.H+.1,0)}var Gn=.72;function es(r){if(Mt[r.id]?.rimSpec)return Mt[r.id].rimSpec;let t=r.id;return t==="schoolbus"?{spokes:10,kind:"steel",rim:2763824}:t==="citybus"||t==="semi"?{spokes:10,kind:"steel",rim:13159634}:t==="truck"?{spokes:10,kind:"steel",rim:14869214}:r.body==="truck"?{spokes:10,kind:"steel",rim:11843774}:t==="compact"?{spokes:5,kind:"plain",rim:11843774}:t==="sedan"?{spokes:8,kind:"thin",rim:14474978}:t==="taxi"?{spokes:6,kind:"plain",rim:11120050}:t==="police"?{spokes:5,kind:"steel",rim:2500652}:t==="crossover"?{spokes:5,kind:"wide",rim:9343640}:t==="muscle"?{spokes:5,kind:"wide",rim:2895410}:t==="sports"?{spokes:10,kind:"thin",rim:3422012}:t==="convertible"?{spokes:7,kind:"thin",rim:14080220}:t==="minivan"?{spokes:6,kind:"plain",rim:11120050}:t==="van"?{spokes:8,kind:"steel",rim:10133156}:t==="midsize"?{spokes:6,kind:"plain",rim:12896461}:t==="suv"?{spokes:6,kind:"wide",rim:12172739}:t==="crewcab"?{spokes:6,kind:"wide",rim:6317162}:t==="sports"?{spokes:10,kind:"thin",rim:3422012}:t==="ghostwake"?{spokes:10,kind:"thin",rim:1780268}:t==="muscle"?{spokes:5,kind:"wide",rim:14080220}:t==="compact"?{spokes:8,kind:"thin",rim:13028048}:t==="pickup"?{spokes:8,kind:"steel",rim:13817048}:t==="van"?{spokes:7,kind:"plain",rim:11120050}:t==="police"?{spokes:7,kind:"plain",rim:9343640}:t==="taxi"?{spokes:6,kind:"plain",rim:12172739}:{spokes:5,kind:"twin",rim:13225426}}function Wh(r,t){let e=t/2,n=r*Gn;return[[n*.99,-e*.86],[r*.9,-e*1],[r*.985,-e*.74],[r,-e*.32],[r,e*.32],[r*.985,e*.74],[r*.9,e*1],[n*.99,e*.86]]}function Fi(r,t,e=5,n=13225426,i="plain",s=!1,o=16,a=0,u=o){let l=new Ot,c=r*Gn,h=t/2,f=K(n);if(s){let B={col:K(1447447),cls:y.RUBBER};ge(l,[[c,-h*.9],[r,-h*.7],[r,h*.7],[c*1.02,h*.96]],8,()=>B,{crease:.5});let N={col:f,cls:y.ALLOY};return ge(l,[[c*1.02,h*.96],[c*.55,h*.8],[.001,h*.9]],8,(G,V)=>V===1&&G%2?{col:K(2763566),cls:y.ALLOY}:N,{crease:.2}),l.build()}let d=[K(1973791),K(855310)],x=K(2236964),g=K(3355446),p={col:x,cls:y.RUBBER},m=Wh(r,t),M=a>=4||u>=18,_=o<16?M?[m[1],m[3],m[4],m[6],m[7]]:[m[0],m[1],m[3],m[4],m[6],m[7]]:m,b=o<16?M?1:2:3;ge(l,_,u,(B,N)=>(N===b?p.col=d[B%2]:N===b-1||N===b+1?p.col=d[(B+1)%2]:p.col=N===b+2&&B%6<3?g:x,p),{crease:.5});let S=K(1710877),E=K(9080210),I=K(4869200),R={col:f,cls:y.ALLOY};ge(l,o<16?[[c*1.03,h*.9],[c*.92,h*.93]]:[[c*1.03,h*.84],[c*1,h*.97],[c*.92,h*.93]],u,()=>R,{crease:.4});let v=o<16?a>=2?6:8:10;ge(l,[[c*.92,h*.93],[c*.9,-h*.7],[c*.3,-h*.7]],v,()=>({col:S,cls:y.ALLOY}),{crease:.4}),ge(l,o<16?[[c*.8,h*.02],[c*.42,h*.02],[c*.3,h*.12]]:[[c*.8,-h*.25],[c*.8,h*.02],[c*.42,h*.02],[c*.3,h*.12]],v,(B,N)=>({col:N===(o<16?1:2)?I:E,cls:y.ALLOY}),{crease:.4});let w=c*.22,T=i==="wide"?.3:i==="thin"?.12:i==="steel"?.2:.17,P=i==="twin"?2:1,C={col:K(9277590),cls:y.ALLOY};for(let B=0;B<e;B++){let N=B/e*Math.PI*2;for(let G=0;G<P;G++){let V=P===2?(G?1:-1)*.12:0,q=[];for(let Y of[0,.5,1]){let F=w+(c*.93-w)*Y,W=N+V*Y,tt=Math.cos(W),at=Math.sin(W),nt=c*T*(1-.3*Y)*(P===2?.55:1)*.5,Rt=h*(.95-(i==="steel"?.1:.26)*(1-Y)*(1-Y*.4)),ft=Rt-h*.24,yt=-at,H=tt,Z=[[nt,Rt],[-nt,Rt],[-nt,ft],[nt,ft],[nt,Rt]].map(([$,Q])=>[tt*F+yt*$,at*F+H*$,Q]);q.push(Z)}pn(l,q,(Y,F)=>F===0?R:F===2&&o<16||F===3&&a>=1?null:C,Y=>[Y[0]*.2,Y[1]*.2,1],{crease:.6})}}i==="steel"&&ge(l,[[c*.92,h*.78],[c*.5,h*.7]],12,()=>R,{crease:.4});let L=i==="steel"?h*.9:h*.72,O=a>=1,z=O?[[w*1.2,L-.01],[w*.6,L+.018],[.001,L+.02]]:[[w*1.2,L-.01],[w*1.05,L+.012],[w*.6,L+.018],[.001,L+.02]];return ge(l,z,O?5:o<16?6:8,(B,N)=>N===(O?1:2)?{col:K(2763566),cls:y.CHROME}:R,{crease:.5}),l.build()}var qh=15133680,Xh=11736602,Yh=13224393,Kh=14260778;function Wo(r){let t=Vo(r,qt),e=t.acc,n=K(1712683);for(let M=0;M<e.count;M++)e.k[M]===y.GLASS&&(e.k[M]=y.TRIM,e.c[M*3]=n[0],e.c[M*3+1]=n[1],e.c[M*3+2]=n[2]);let i=(M,_)=>{let b=e.count,S=[0,0];for(let E=0;E<M.count;E++)_(M.uv[E*2],M.uv[E*2+1],S),e.vert(M.p[E*3],M.p[E*3+1],M.p[E*3+2],M.n[E*3],M.n[E*3+1],M.n[E*3+2],K(S[0]),S[1]);for(let E of M.i)e.i.push(b+E)},s=(M,_,b)=>{for(let S in ln){let E=ln[S];if(E.half===M&&E.row==="top"==_<.5){b[0]=E.bg,b[1]=y.LIVERY;return}}b[0]=2105892,b[1]=y.TRIM};i(t.headAcc,(M,_,b)=>{M>=.6&&(_<.25||_>.75)?s(0,_,b):M>=.6?(b[0]=J,b[1]=y.PLATE):M>.5?(b[0]=1447963,b[1]=y.TRIM):(b[0]=qh,b[1]=y.GLOW)}),i(t.tailAcc,(M,_,b)=>{let S=Math.floor(M*8);M>=.6&&(_<.25||_>.75)?s(1,_,b):M>=.6?(b[0]=J,b[1]=y.PLATE):S===1?(b[0]=Yh,b[1]=y.TRIM):S===2?(b[0]=Kh,b[1]=y.GLOW):(b[0]=Xh,b[1]=y.GLOW)});let{wr:o,tw:a,ax:u,az:l}=Xt(r),c=es(r).rim,h=K(1447447),f=K(1184275),d=K(5593181),x=K(c).map((M,_)=>Math.max(M,d[_])),g=x.map(M=>M*.22+.006),p=x.map(M=>M*.6),m=12;for(let M of[u,-u])for(let _ of[1,-1]){let b=_*(l+a/2-.022),S=_*(l-a/2),E=_*(l+a/2),I=_*(l+a/2-.03);for(let R=0;R<m;R++){let v=R/m*Math.PI*2,w=(R+1)/m*Math.PI*2,T=(v+w)/2,P=Math.cos(v),A=Math.sin(v),C=Math.cos(w),L=Math.sin(w);if(Math.sin(T)<.3){let q=[[P,A,b],[C,L,b],[C,L,S],[P,A,S]].map(([Y,F,W])=>e.vert(M+Y*o,o+F*o,W,Y,F,0,f,y.RUBBER));_>0?(e.tri(q[0],q[3],q[2]),e.tri(q[0],q[2],q[1])):(e.tri(q[0],q[1],q[2]),e.tri(q[0],q[2],q[3]))}let O=o*Gn,z=[[P,A,o,b],[C,L,o,b],[C,L,O,E],[P,A,O,E]].map(([q,Y,F,W])=>e.vert(M+q*F,o+Y*F,W,q*.55,Y*.55,_*.83,h,y.RUBBER));_>0?(e.tri(z[0],z[1],z[2]),e.tri(z[0],z[2],z[3])):(e.tri(z[0],z[2],z[1]),e.tri(z[0],z[3],z[2]));let B=R%2?g:x,N=e.vert(M,o,I,0,0,_,R%2?g:p,y.ALLOY),G=e.vert(M+P*O,o+A*O,E,0,0,_,B,y.ALLOY),V=e.vert(M+C*O,o+L*O,E,0,0,_,B,y.ALLOY);_>0?e.tri(N,G,V):e.tri(N,V,G)}}return e.build()}var Zh=1581098,Jh=1908256;function jh(r){let t=zo(r),e=Uo(t),n=t.tipX(.72,!1),i=t.tipX(.72,!0),s=[n,e.xC,e.xR0,e.xR1,e.xA,i],o=t.tipX(.965,!1),a=t.tipX(.965,!0),u=[];o<e.xC-.12&&u.push(o),a>e.xA+.12&&u.push(a),u.push((e.xA+a)/2,(e.xR0+e.xR1)/2);for(let l of u)s.length<(t.S.open?7:8)&&s.push(l);return t.S.open&&s.push(e.xR1-.03),{sh:t,gs:e,xs:wi(s,.02)}}function $h(r,t,e){let n=r.planW(e),i=r.sill(e),s=r.yc(e),o=r.deckW(e),a=[[n*.88,i],[n,i+Math.min(.14,(s-i)*.3)],[o*.995,s]],u=t.g;if(r.S.open&&e>=t.xC-1e-6&&e<t.xR1-.01){let l=r.top(e),c=r.S.floor*r.H;a.push([o-.07,l],[o-.08,c+.05],[o*.5,c],[0,c])}else if(e>=t.xC-1e-6&&e<=t.xA+1e-6){let l=t.baseW(e),c=t.baseY(e),h=Math.max(c,t.roof(e)),f=t.roofY-c,d=h-c,x=Math.max(0,Math.min(1,d/Math.max(.05,f))),g=Math.max(l-u.tumble*x*f,l*.5),p=Math.min(.07,d*.15);d>.05?a.push([l,c],[l+(g-l)*.9,h-p],[g*.95,h],[0,h+t.crown*x]):a.push([l,c],[l*.8,c+.004],[l*.5,c+.008],[0,c+.012])}else if(r.inBed(e)){let l=r.top(e),c=r.S.floor*r.H;a.push([o-.07,l],[o-.08,c+.05],[o*.5,c],[0,c])}else a.push([o*.86,se(r,e,o*.86)],[o*.6,se(r,e,o*.6)],[o*.3,se(r,e,o*.3)],[0,r.top(e)]);return a}function qo(r){let{sh:t,gs:e,xs:n}=jh(r),i=new Ot,s=n.map(F=>Ci($h(t,e,F),F));if(t.S.lean)for(let F of s)for(let W of F){let tt=t.lean(W[0],W[1]);W[0]+=W[0]>t.mid?-tt:tt}let o=(s[0].length+1)/2,a=e.g,u=t.L,l={col:K(J),cls:y.PAINT},c={col:K(et),cls:y.TRIM},h={col:K(Zh),cls:y.TRIM},f={col:K(Jh),cls:y.TRIM},d=(F,W)=>W&&F>W[0]*u&&F<W[1]*u,x=Go(t.S),g=x!=null?{col:K(x),cls:y.LIVERY}:l,p=t.S.livery==="police"?{col:K(15921904),cls:y.LIVERY}:null;le(i,s,(F,W)=>{let tt=Ge(W,o),at=(n[F]+n[F+1])/2;if(tt===0)return c;if(t.inBed(at)&&tt>=3)return f;if(p&&tt===1&&at>t.S.seams[2]*u&&at<t.S.seams[0]*u)return p;let nt=at>e.xC&&at<e.xA;return nt&&tt===3?d(at,a.side)||d(at,a.rearSide)||at>e.xR1?h:l:nt&&tt>=4?at>e.xR1+.01||at<e.xR0-.01&&a.rear?h:tt>=5||!a.rail?g:l:l},{crease:ph});for(let F of[0,1]){let W=s[F?s.length-1:0],tt=F?1:-1,at=0,nt=0;for(let ht of W)at+=ht[0]/W.length,nt+=ht[1]/W.length;for(let ht=0;ht<W.length;ht++){let Rt=W[ht],ft=W[(ht+1)%W.length],yt=l,H=i.vert(at,nt,0,tt,0,0,yt.col,yt.cls),Z=i.vert(Rt[0],Rt[1],Rt[2],tt,0,0,yt.col,yt.cls),$=i.vert(ft[0],ft[1],ft[2],tt,0,0,yt.col,yt.cls);F?i.tri(H,$,Z):i.tri(H,Z,$)}}let m=(F,W,tt,at,nt,ht,Rt,ft)=>{let yt=K(Rt),H=it=>F===M||F===_?F-Math.sign(ht)*t.lean(F,it):F,Z=Math.sign(ht),$=[[H(W),W,at],[H(W),W,nt],[H(tt),tt,nt],[H(tt),tt,at]].map(it=>i.vert(it[0]+ht*.012,it[1],it[2],Z,0,0,yt,ft));ht>0==nt>at?(i.tri($[0],$[2],$[1]),i.tri($[0],$[3],$[2])):(i.tri($[0],$[1],$[2]),i.tri($[0],$[2],$[3]))},M=n[n.length-1],_=n[0],b=t.planW(M),S=t.planW(_),E=ko(r),I={yb:t.bottom(t.x1-.06),yt:t.yc(t.x1-.22)},R={yb:t.bottom(t.x0+.06),yt:t.yc(t.x0+.22)},v=(F,W)=>F.yb+W*(F.yt-F.yb),w=E.head,T=E.tail,P=E.grille,A=Math.max(.42,w.q[0]),C=v(I,w.f[0]+(w.f[1]-w.f[0])*.3),L=v(I,Math.min(.96,w.f[1]));m(M,C-.03,L+.02,-b*.95,b*.95,.35,2106150,y.TRIM);for(let F of[1,-1])m(M,C,L,F*b*A,F*b*.93,1,14673646,y.GLOW),T&&m(_,v(R,T.f[0]),v(R,Math.min(.96,T.f[1])),F*S*Math.max(.42,T.q[0]),F*S*.93,-1,12588052,y.GLOW);if(P){let F=Math.min(P.q[1],A-.03),W=.035,tt=v(I,P.f[0]),at=Math.min(v(I,Math.min(.95,P.f[1])),L);P.bezel&&m(M,tt-W,at+W,-b*(F+W),b*(F+W),.65,P.bezel,P.bezel===gt?y.CHROME:y.TRIM),m(M,tt,at,-b*F,b*F,1,1711135,y.TRIM)}let{wr:O,tw:z,ax:B,az:N}=Xt(r),G=K(6975092),V=K(1184275),q=K(Ni),Y=t.S.frame?[B,-B,-B-1.08]:[B,-B];for(let F of Y){let W=t.wheels.some(tt=>Math.abs(tt-F)<.01);for(let tt of[1,-1]){if(W){let ft=tt*(t.planW(F)+.006),yt=i.vert(F,O,ft,0,0,tt,q,y.TRIM),H=[];for(let Z=0;Z<=4;Z++){let $=Z/4*Math.PI,Q=t.R+.05;H.push(i.vert(F+Math.cos($)*Q,O+Math.sin($)*Q,ft,0,0,tt,q,y.TRIM))}for(let Z=0;Z<4;Z++)tt>0?i.tri(yt,H[Z],H[Z+1]):i.tri(yt,H[Z+1],H[Z])}let at=tt*(W?Math.max(N+z/2,t.planW(F)+.012):N+z/2),nt=i.vert(F,O,at,0,0,tt,G,y.ALLOY),ht=[];for(let ft=0;ft<8;ft++){let yt=ft/8*Math.PI*2+Math.PI/8;ht.push(i.vert(F+Math.cos(yt)*O,O+Math.sin(yt)*O,at,0,0,tt,V,y.RUBBER))}for(let ft=0;ft<8;ft++)tt>0?i.tri(nt,ht[ft],ht[(ft+1)%8]):i.tri(nt,ht[(ft+1)%8],ht[ft]);let Rt=at-tt*z;for(let ft=4;ft<8;ft++){let yt=ft/8*Math.PI*2+Math.PI/8,H=(ft+1)/8*Math.PI*2+Math.PI/8,Z=(yt+H)/2,$=[Math.cos(Z),Math.sin(Z),0],Q=[[yt,at],[H,at],[H,Rt],[yt,Rt]].map(([it,mt])=>i.vert(F+Math.cos(it)*O,O+Math.sin(it)*O,mt,$[0],$[1],0,V,y.RUBBER));tt>0?(i.tri(Q[0],Q[3],Q[2]),i.tri(Q[0],Q[2],Q[1])):(i.tri(Q[0],Q[1],Q[2]),i.tri(Q[0],Q[2],Q[3]))}}}return Qh(i,t,e,r,m),i.build()}function Qh(r,t,e,n,i){let s=t.S,o=t.L,a=t.H,u=t.hw;if(s.sign==="taxi"&&D(r,16181680,y.LIVERY,.24,.2,.78,(e.xR0+e.xR1)/2-.08,e.roofY+e.crown+.13,0),s.box){let l=s.box.x0*o,c=s.box.x1*o,h=s.box.y0,f=s.box.y1*a,d={col:K(15790316),cls:y.LIVERY},x={col:K(12172996),cls:y.ALLOY};Wt(r,l,c,h,f,u,.06,1,(g,p)=>p[0]<-.9?x:d),D(r,1842205,y.TRIM,c-l+.6,.3,1,(l+c+.6)/2,h-.15,0);for(let g of[1,-1])i(l-.04,.66,.82,g*(u-.15),g*(u-.4),-1,12588052,y.GLOW)}if(s.frame){let l=-o/2,c=t.x0;D(r,1842205,y.TRIM,c-l+.3,.3,1,(c+l+.3)/2,.98,0),D(r,2895152,y.TRIM,1.3,.14,2,-n.wheelBase/2-.55,1.17,0);for(let h of[1,-1])i(l-.04,.78,.94,h*(u-.2),h*(u-.45),-1,12588052,y.GLOW)}}var be=16777215,Dt=2303274,Xo=3882564,Yo=1447706,Vn=11449274,t0=.13,rs=new Bt,Ko=new oe,Oi=new Zt,Ui=new k,ki=new k,e0=new k(0,1,0),zi=new k;function mn(r,t,e,n=0,i=0,s=0,o=1,a=1,u=1){return Ko.set(n,i,s),Oi.setFromEuler(Ko),Ui.set(r,t,e),ki.set(o,a,u),rs.compose(Ui,Oi,ki)}function te(r,t,e,n,i,s,o,a,u,l=0,c=0,h=0){r.geo(new Nt(n,i,s),t,e,mn(o,a,u,l,c,h))}function Wn(r,t,e,n,i,s,o,a,u,l=8,c=0,h=0){r.geo(new Ce(.5,l,Math.max(4,l-3)),t,e,mn(o,a,u,0,c,h,n,i,s))}function kt(r,t,e,n,i,s,o=6){zi.set(s[0]-i[0],s[1]-i[1],s[2]-i[2]);let a=zi.length();a>1e-6&&(zi.multiplyScalar(1/a),Oi.setFromUnitVectors(e0,zi),Ui.set((i[0]+s[0])/2,(i[1]+s[1])/2,(i[2]+s[2])/2),ki.set(1,1,1),rs.compose(Ui,Oi,ki),r.geo(new It(n,n,a,o,1,!1),t,e,rs))}function ns(r,t,e,n,i,s,o,a,u=8){r.geo(new Ce(.5,u,Math.max(4,u-3)),be,0,mn(s,o,a,0,0,0,e,n,i),(t+.5)/8,.5)}function is(r,t,e,n,i,s,o,a){r.geo(new Nt(e,n,i),be,0,mn(s,o,a),(t+.5)/8,.5)}function Jo(r){let t=r.id==="sportbike";return{sport:t,rim:t?2895410:11843774,fairing:t}}var Zo=new Map;function ss(r,t=!1){let e=r.wheelRadius,n=Jo(r),i=r.id+(t?":lite":""),s=Zo.get(i);return s||(s=Fi(e,t0,n.sport?5:6,n.rim,"thin",t,t?8:12,0),Zo.set(i,s)),s}function jo(r){let t=r.wheelBase,e=r.wheelRadius,n=r.height,i=r.length;return{wr:e,ax:t/2,az:0,exhaust:[-i/2+.05,.36,.2],hood:[t*.2,n*.72],head:[t/2+.22,n*.78,0],tail:[-t/2-.3,n*.7,0],roofY:n,roofX:-.1,bike:!0}}function os(r,t=!1){let{sport:e}=Jo(r),n=r.wheelBase,i=r.wheelRadius,s=r.height,o=r.width/2,a=n/2,u=-n/2,l=t?6:10,c=t?5:6,h=new Ot,f=new Ot,d=new Ot,x=new Ot,g=a-.26,p=e?s*.8:s*.84;for(let C of[1,-1])kt(h,Vn,y.CHROME,.022,[g,p,C*.09],[a,i,C*.085],c),kt(h,Dt,y.TRIM,.03,[g-.01,p+.08,C*.09],[g+.07,p-.2,C*.09],c);te(h,Dt,y.TRIM,.07,.06,.2,g,p+.04,0);let m=p+(e?.03:.1),M=e?.2:o-.08;if(kt(h,Dt,y.TRIM,.016,[g,m,-M],[g,m,M],5),!e)for(let C of[1,-1])kt(h,Dt,y.TRIM,.014,[g,m,C*M],[g+.05,m+.1,C*(M+.01)],4);for(let C of[1,-1])te(h,Yo,y.RUBBER,.1,.03,.035,g,m,C*(M-.01)),t||(kt(h,Dt,y.TRIM,.01,[g-.02,m,C*(M-.04)],[g-.06,m+.14,C*(M+.02)],4),Wn(h,Dt,y.TRIM,.04,.09,.12,g-.06,m+.16,C*(M+.03),6));let _=[u+.44,i+.06,0],b=u+.5,S=s*.7;kt(h,Dt,y.TRIM,.026,[g-.03,p-.04,.06],[b+.25,S-.04,.07],c),kt(h,Dt,y.TRIM,.026,[g-.03,p-.04,-.06],[b+.25,S-.04,-.07],c),kt(h,Dt,y.TRIM,.024,[g-.05,p-.12,.05],[_[0]+.1,_[1]+.05,.08],c),kt(h,Dt,y.TRIM,.024,[g-.05,p-.12,-.05],[_[0]+.1,_[1]+.05,-.08],c),kt(h,Dt,y.TRIM,.022,[_[0]+.05,_[1]+.05,.08],[b+.25,S-.06,.07],c),kt(h,Dt,y.TRIM,.022,[_[0]+.05,_[1]+.05,-.08],[b+.25,S-.06,-.07],c);for(let C of[1,-1])kt(h,Dt,y.TRIM,.026,[_[0],_[1],C*.1],[u,i,C*.085],c);let E=(g+_[0])/2+.02,I=i+.17;if(te(h,Xo,y.TRIM,.4,.26,.24,E,I,0),te(h,Xo,y.CHROME,.2,.16,.3,E+.1,I+.2,0,0,0,e?-.35:-.15),te(h,Dt,y.TRIM,.34,.07,.2,E-.02,i-.02,0),!t){kt(h,Vn,y.CHROME,.018,[_[0]+.12,_[1]+.3,0],[_[0]-.05,_[1]+.02,0],5),te(h,Dt,y.TRIM,.5,.025,.04,(_[0]+u)/2,i+.03,.14);for(let C of[1,-1])te(h,Vn,y.CHROME,.05,.03,.09,E-.05,i*.9,C*.2)}kt(h,Vn,y.CHROME,.04,[E+.14,i+.04,.17],[E-.1,i+.04,.2],c),kt(h,Vn,y.CHROME,.05,[E-.1,i+.04,.2],[u-.1,i+.2,.2],c),te(h,Dt,y.TRIM,.04,.04,.06,u-.12,i+.2,.2);let R=(g+b)/2+.06,v=S+.06;Wn(h,be,y.PAINT,e?.6:.52,e?.2:.26,e?.32:.34,R,v+.04,0,l,0,e?-.08:0);let w=e?.62:.56,T=u+.1,P=T-w/2;Wn(h,be,y.PAINT,w,e?.16:.15,.2,T,S+.05,0,l,0,e?.14:.06);for(let C of[.07,-.07])kt(h,Dt,y.TRIM,.02,[b+.25,S-.05,C],[T,S-.02,C*.8],c);te(h,Yo,y.RUBBER,e?.34:.58,.07,e?.2:.28,b+(e?.1:0),S+(e?.01:.04),0);let A=(C,L,O,z)=>h.geo(new It(L,L,O,t?6:10,1,!0,-Math.PI/2,Math.PI),be,y.PAINT,mn(C,i+z,0,-Math.PI/2,0,0));if(A(a,i+.045,.14,.005),A(u,i+.05,.16,.01),e){Wn(h,be,y.PAINT,.5,.34,.32,a-.27,p-.08,0,l,0,-.25);for(let C of[1,-1])Wn(h,be,y.PAINT,.52,.26,.07,E+.05,I+.1,C*.15,6,0,.05);te(h,be,y.PAINT,.4,.04,.24,E-.05,i+.01,0)}else for(let C of[1,-1])te(h,be,y.PAINT,.28,.14,.03,b+.02,S-.1,C*.15);if(t||te(h,14605264,y.TRIM,.012,.11,.2,P+.02,S-.03,0),e?ns(d,1,.12,.13,.22,a-.04,p-.06,0,8):ns(d,1,.14,.2,.2,g+.1,p-.02,0,10),!t)for(let C of[1,-1])ns(d,3,.04,.05,.05,g+.02,p-.08,C*.16,5);return is(x,0,.03,.06,.18,P+.03,S+.07,0),is(x,1,.03,.04,.05,P+.05,S+.03,.1),is(x,1,.03,.04,.05,P+.05,S+.03,-.1),e&&f.geo(new Nt(.03,.16,.22),10467784,y.GLASS,mn(a-.2,p+.14,0,0,0,-.9)),n0(f,r,t),{body:h.build(),glass:i0(f.build()),lamps:r0(d,x)}}function n0(r,t,e){let n=t.length/2+.02,i=t.width/2*.62,s=e?8:12,o=[[.55,.55],[.93,.7],[1,.45],[1,0]],a=[0,0,0,.18],u=K(0),l=[];for(let f=0;f<=s;f++){let d=f/s*Math.PI*2,x=Math.cos(d),g=Math.sin(d);l.push(o.map(([p,m],M)=>[x*(n*p+a[M]),g*(i*p+a[M]),m]))}let c=l.map(f=>f.map(([d,x,g])=>r.vert(d,.02,x,0,1,0,u,y.SHADOW,g,0))),h=r.vert(0,.02,0,0,1,0,u,y.SHADOW,.55,0);for(let f=0;f<s;f++){r.tri(h,c[f+1][0],c[f][0]);for(let d=0;d<o.length-1;d++)r.tri(c[f][d],c[f+1][d],c[f+1][d+1]),r.tri(c[f][d],c[f+1][d+1],c[f][d+1])}}function i0(r){let t=r.attributes.aCls,e=t.count,n=new Float32Array(e*3);for(let i=0;i<e;i++)t.getX(i)===y.SHADOW&&(n[i*3+1]=1);return r.morphAttributes.position=[new ct(n,3)],r.morphTargetsRelative=!0,r}function r0(r,t){let e=new Ot,n=(c,h)=>{let f=e.count;for(let d=0;d<c.count;d++)e.vert(c.p[d*3],c.p[d*3+1],c.p[d*3+2],c.n[d*3],c.n[d*3+1],c.n[d*3+2],[c.c[d*3],c.c[d*3+1],c.c[d*3+2]],c.k[d],h+c.uv[d*2]*.5,c.uv[d*2+1]);for(let d of c.i)e.i.push(f+d);return e.count-f},i=n(r,0),s=n(t,.5),o=e.build(),a=e.count,u=new Float32Array(a*3),l=new Float32Array(a*3);for(let c=0;c<i;c++)e.p[c*3]>0&&(u[c*3]=-.5);for(let c=i;c<i+s;c++)e.p[c*3]<0&&(l[c*3]=.5);return o.morphAttributes.position=[new ct(u,3),new ct(l,3)],o.morphTargetsRelative=!0,o}var Ve=r=>[r,r,r*1.06],s0=Number.isFinite,$o=Ve(.021),o0=Ve(.06),a0=Ve(.034),l0=Ve(.027),Qo=[Ve(.04),Ve(.026)],c0=Ve(.008),ea=60;function u0(r,t){let e=r.pos,n=r.cls,i=r.idx,s=r.col,o=n.length,a=new Float32Array(o),u=new Uint8Array(o),l=0;for(let A=0;A<o;A++){let C=Math.sqrt(e[A*3]*e[A*3]+e[A*3+1]*e[A*3+1]);a[A]=C,n[A]===t&&(C>l&&(l=C),s[A*3]+s[A*3+1]+s[A*3+2]<.3&&(u[A]=1))}if(!(l>0))return null;let c=0;for(let A=0;A<o;A++)!u[A]&&a[A]>c&&a[A]<l*.97&&(c=a[A]);c<l*.4&&(c=l*.62);let h=c-.004,f=new Uint32Array(i.length),d=0,x=0,g=l,p=1/0,m=-1/0;for(let A=0;A+2<i.length;A+=3){let C=i[A],L=i[A+1],O=i[A+2],z=a[C],B=a[L],N=a[O],G=u[C]&&u[L]&&u[O],V=!G&&n[C]===t&&n[L]===t&&n[O]===t&&(u[C]||u[L]||u[O])&&Math.max(z,B,N)>c+.01;if((G||V)&&((z+B+N)/3>=h||Math.max(z,B,N)>c+.01&&Math.min(z,B,N)>=c*.7)){x++;for(let q=0;q<3;q++){let Y=i[A+q],F=a[Y],W=e[Y*3+2];F<g&&(g=F),!(F<h)&&(W<p&&(p=W),W>m&&(m=W))}}else f[d++]=C,f[d++]=L,f[d++]=O}if(x<ea||l-g<.02||m-p<.04)return null;g=Math.min(c,l-.02);let M=0,_=-1/0;for(let A=0;A<d;A++){let C=a[f[A]];C>M&&C<=l&&(M=C)}let b=0,S=0,E=0,I=0,R=-1,v=0,w=new Uint32Array(16);for(let A=0;A<d;A++){let C=f[A];if(a[C]<M-.012||(e[C*3+2]>_&&(_=e[C*3+2]),u[C]))continue;b+=s[C*3],S+=s[C*3+1],E+=s[C*3+2],I++;let L=n[C]&15;++w[L]>v&&(v=w[L],R=L)}let T=I&&M>l*.4&&s0(_)?{r:Math.min(M,g),z:Math.min(_+.003,m),col:[b/I,S/I,E/I],cls:R}:null,P=T?T.z:-1/0;return{tris:x,keep:f.subarray(0,d),ri:g,ro:l,z0:p,z1:m,bz:P,lip:T}}function h0(r){let t=r>=10?[[0,.8,"guard"],[.3,1,"letter"],[.55,1,"wall"],[.9,.88,"edge"]]:r>=7?[[0,.82,"guard"],[.3,1,"letter"],[.72,.98,"edge"]]:r>=4?[[0,.84,"letter"],[.62,1,"edge"]]:[[0,.86,"wall"]],e=r>=10?[[.74,"block"],[.4,"groove"],[.29,"block"],[-.29,"groove"],[-.4,"block"]]:r>=6?[[.76,"block"],[.09,"groove"],[-.09,"block"]]:r===5?[[.76,"block"],[0,"block2"]]:r===4?[[.76,"block"]]:[[.94,"block"]],n=r>=4?.76:.94,i=r>=4?t.slice():[[0,1,"wall"]];for(let[s,o]of e)i.push([1,s,o]);return r===2?i.push([1,-n,""]):i.push([1,-n,"wall"],[0,-.86,""]),i}var ta=32;function f0(r,t=0){if(r<ea)return null;for(let[e,n]of[[40,.88],[ta,0]]){let i=null,s=0;for(let o of[10,7,5,4,3,2]){let a=Math.min(56,Math.floor(r/(2*(o+t))/2)*2),u=2*a*(o+t);a>=e&&u>s&&(s=u,i={seg:a,rows:o})}if(i&&s>=r*n)return i}return{seg:ta,rows:2}}function na(r,t){let e=u0(r,t);if(!e)return null;let n=f0(e.tris,e.lip?1:0);if(!n)return null;let{seg:i}=n,s=h0(n.rows),o=(e.z0+e.z1)/2,a=(e.z1-e.z0)/2,u=e.ro-e.ri,l=s.map(([A,C])=>[e.ri+u*A,o+a*C]);e.bz>l[0][1]&&(l[0][1]=e.bz);let c=l.map((A,C)=>{let L=0,O=0;for(let[B,N]of[[C-1,C],[C,C+1]]){if(B<0||N>=l.length)continue;let G=l[N][1]-l[B][1],V=-(l[N][0]-l[B][0]),q=(l[B][0]+l[N][0])/2-(e.ri+u*.45),Y=(l[B][1]+l[N][1])/2-o;G*q+V*Y<0&&(G=-G,V=-V);let F=Math.hypot(G,V)||1;L+=G/F,O+=V/F}let z=Math.hypot(L,O)||1;return[L/z,O/z]}),h=n.rows+(e.lip?1:0),f=r.pos.length/3,d=f+h*i*4,x=e.keep.length,g=new Float32Array(d*3),p=new Float32Array(d*3),m=new Float32Array(d*3),M=new Float32Array(d);g.set(r.pos),p.set(r.nor),m.set(r.col),M.set(r.cls);let _=new Uint32Array(x+h*i*6);_.set(e.keep);let b=new Float64Array(i+1),S=new Float64Array(i+1);for(let A=0;A<=i;A++){let C=A%i/i*Math.PI*2;b[A]=Math.cos(C),S[A]=Math.sin(C)}let E=f,I=x,R=(A,C,L,O,z,B,N)=>{g[E*3]=A*b[L],g[E*3+1]=A*S[L],g[E*3+2]=C,p[E*3]=O*b[L],p[E*3+1]=O*S[L],p[E*3+2]=z,m[E*3]=B[0],m[E*3+1]=B[1],m[E*3+2]=B[2],M[E++]=N},v=(A,C)=>{C?(_[I++]=A,_[I++]=A+2,_[I++]=A+1,_[I++]=A,_[I++]=A+3,_[I++]=A+2):(_[I++]=A,_[I++]=A+1,_[I++]=A+2,_[I++]=A,_[I++]=A+2,_[I++]=A+3)},w=i>>1,T=Math.max(1,Math.round(i/7));for(let A=0;A+1<l.length;A++){let C=s[A][2],L=Math.PI*2/i,O=[l[A][0]*(Math.cos(L)-1),l[A][0]*Math.sin(L),0],z=[l[A+1][0]*Math.cos(L)-l[A][0],l[A+1][0]*Math.sin(L),l[A+1][1]-l[A][1]],B=O[1]*z[2]-O[2]*z[1],N=O[0]*z[1]-O[1]*z[0],G=B*(c[A][0]+c[A+1][0])+N*(c[A][1]+c[A+1][1])<0;for(let V=0;V<i;V++){let q=C==="groove"?c0:C==="block"?Qo[V%2]:C==="block2"?Qo[(V+1)%2]:C==="letter"?V%w<T?o0:$o:C==="guard"?a0:C==="edge"?l0:$o,Y=E;R(l[A][0],l[A][1],V,c[A][0],c[A][1],q,t),R(l[A][0],l[A][1],V+1,c[A][0],c[A][1],q,t),R(l[A+1][0],l[A+1][1],V+1,c[A+1][0],c[A+1][1],q,t),R(l[A+1][0],l[A+1][1],V,c[A+1][0],c[A+1][1],q,t),v(Y,G)}}if(e.lip){let A=e.lip.r*.93,C=l[0][0],L=e.lip.z,O=l[0][1];for(let z=0;z<i;z++){let B=E;R(A,L,z,0,1,e.lip.col,e.lip.cls),R(A,L,z+1,0,1,e.lip.col,e.lip.cls),R(C,O,z+1,0,1,e.lip.col,e.lip.cls),R(C,O,z,0,1,e.lip.col,e.lip.cls),v(B,!0)}}let P={pos:g,nor:p,col:m,cls:M,idx:_,tris:_.length/3,was:r.idx.length/3,seg:i,rows:n.rows};return r.uv&&(P.uv=new Float32Array(d*2),P.uv.set(r.uv)),P}var cs=new Map,Bi=new WeakMap;function d0(r){let t=r.attributes;if(!r.index||!t.aCls||!t.normal||!t.color)return r;let e=Bi.get(r);if(e)return e;let n=na({pos:t.position.array,nor:t.normal.array,col:t.color.array,cls:t.aCls.array,idx:r.index.array,uv:t.uv?t.uv.array:null},y.RUBBER);if(!n)return Bi.set(r,r),r;let i=new Vt;return Bi.set(r,i),Bi.set(i,i),i.setAttribute("position",new Lt(n.pos,3)),i.setAttribute("normal",new Lt(n.nor,3)),i.setAttribute("color",new Lt(n.col,3)),i.setAttribute("aCls",new Lt(n.cls,1)),n.uv&&i.setAttribute("uv",new Lt(n.uv,2)),i.setIndex(new Lt(n.idx,1)),i.boundingSphere=r.boundingSphere,i.boundingBox=r.boundingBox,i}var ia=new Map,qn=new Vt;qn.setAttribute("position",new ct([0,0,0,0,0,0,0,0,0],3));function as(r,t=!1,e=0){let{wr:n,tw:i}=Xt(r),s=es(r),o=Di(r)?12:16,a=Di(r)?jr(r)==="heavy"?e>=5?14:16:e>=5?16:e>=4?18:20:16;t&&(e=0);let u=n.toFixed(3)+":"+i.toFixed(3)+":"+s.spokes+":"+s.kind+":"+s.rim+(t?":lite":"")+":"+o+":"+a+":"+e,l=ia.get(u);return l||(l=Fi(n,i,s.spokes,s.rim,s.kind,t,o,e,t?o:a),t||(l=d0(l)),ia.set(u,l)),l}var p0=5990,m0=5,Hi=r=>r&&r.index?r.index.count/3:0;function g0(r,t){return Hi(r.body)+Hi(r.glass)+Hi(r.lamps)+4*Hi(t)}function x0(r){let t=os(r,!1),e=os(r,!0),n=ss(r),i=ss(r,!0),s=jo(r),o=u=>u&&u.index?u.index.count/3:0;s.bodyTris=o(t.body),s.midTris=o(e.body),s.farTris=o(e.body);let a={fleet:!1,bike:!0,body:t.body,mid:e.body,far:e.body,glass:t.glass,glassMid:e.glass,lamps:t.lamps,lampsMid:e.lamps,wheel:n,wheelMid:i,trim:0,wheelSphere:new ke(new k(0,s.wr,0),Math.hypot(s.ax+s.wr,s.wr)+.05),anchors:s};return cs.set(Gi(r),a),a}function Gi(r){return r.model||r.id}var ls=new Map;function _0(r){let t=Gi(r);return ls.has(t)||ls.set(t,qo(r)),ls.get(t)}function M0(r){let t=cs.get(Gi(r));if(t)return t;if(r.body==="bike")return x0(r);let e=Di(r),n=Hn(r,!0),i=as(r),s=0;if(e&&jr(r)!=="heavy")for(;s<m0&&g0(n,i)>p0;)s++,s===3&&(n=Hn(r,!0,!1,s)),i=as(r,!1,s);let o=e?{body:Wo(r),glass:qn,lamps:null}:Hn(r,!0,!0),a=e?{body:_0(r)}:Hn(r,!1),u=n.shape,l=n.gh,c=kn(r),{wr:h,tw:f,ax:d,az:x}=Xt(r),g=u.bottom(u.x0+.3)+.04,p=c.exhaust?c.exhaust.z*u.hw*2*(c.exhaust.n===2?1:-1):-.4,m=_=>_&&_.index?_.index.count/3:0,M={exhaust:[r.body==="truck"?u.x0-.2:u.x0-.05,r.body==="truck"?r.height+.2:g,p],exhaust2:c.exhaust&&c.exhaust.n===2?[u.x0-.05,g,-p]:null,hood:[r.body==="van"||r.body==="truck"?u.x1-.5:(l.xA+u.x1)/2,u.top((l.xA+u.x1)/2)+.05],head:[u.x1+.05,u.yc(u.x1-.1)-.06,u.hw*.68],tail:r.body==="truck"?[-r.length/2-.05,.55,r.width/2-.22]:[u.x0-.05,u.yc(u.x0+.1)-.06,u.hw*.7],roofY:l.roofY+l.crown,roofX:(l.xR0+l.xR1)/2,wr:h,ax:d,az:x,bodyTris:m(n.body),midTris:m(o.body),farTris:m(a.body)};return t={fleet:e,body:n.body,mid:o.body,far:a.body,glass:n.glass,glassMid:o.glass,lamps:n.lamps||qn,lampsMid:o.lamps||qn,wheel:i,wheelMid:as(r,!0),trim:s,wheelSphere:new ke(new k(0,h,0),Math.hypot(d+h,x+f)+.05),anchors:M},cs.set(Gi(r),t),t}function We(r){if(!r||r===qn)return null;let t=r.morphAttributes.position;return{a:Object.keys(r.attributes).map(e=>{let n=r.attributes[e];return[e,n.array,n.itemSize,n.normalized]}),i:r.index?r.index.array:null,m:t?t.map(e=>[e.array,e.itemSize]):null,mr:r.morphTargetsRelative,gr:r.groups.map(e=>[e.start,e.count,e.materialIndex])}}function ra(r){let t=M0(r),e={fleet:t.fleet,trim:t.trim,anchors:t.anchors,body:We(t.body),mid:We(t.mid),far:We(t.far),glass:We(t.glass),glassMid:We(t.glassMid),lamps:We(t.lamps),lampsMid:We(t.lampsMid)},n=new Set;for(let i of["body","mid","far","glass","glassMid","lamps","lampsMid"]){let s=e[i];if(s){for(let o of s.a)n.add(o[1].buffer);if(s.i&&n.add(s.i.buffer),s.m)for(let o of s.m)n.add(o[0].buffer)}}return{pack:e,buffers:[...n]}}var K1=100/5400;var y0=Math.PI*2;var us={ambulance:{id:"ambulance",label:"Careline",body:"truck",service:"ambulance",siren:!0,emergency:!0,extra:"treat",length:6.2,width:2.2,height:2.8,wheelBase:3.7,wheelRadius:.38,mass:4200,maxSpeed:42.5,reverseSpeed:7,accel:2.5,brake:8.4,grip:.8,steerMax:.46,lockRate:2.8,returnRate:3.6,drive:"rwd",gears:5,power:195,firstGear:14,cgFront:.55,health:1600,colors:[16053488]},towtruck:{id:"towtruck",label:"Hookton",body:"truck",service:"tow",beacon:!0,extra:"hook",length:6.8,width:2.3,height:2.6,wheelBase:4,wheelRadius:.45,mass:5200,maxSpeed:38,reverseSpeed:6,accel:2,brake:7.9,grip:.76,steerMax:.45,lockRate:2.7,returnRate:3.5,drive:"rwd",gears:5,power:180,firstGear:11,cgFront:.55,health:1800,colors:[15246103]},firetruck:{id:"firetruck",label:"Brandwell",body:"truck",service:"fire",siren:!0,emergency:!0,extra:"cannon",length:9,width:2.5,height:3.3,wheelBase:5,wheelRadius:.52,mass:14e3,maxSpeed:30,reverseSpeed:5,accel:1.2,brake:6.9,grip:.68,steerMax:.42,lockRate:2.55,returnRate:3.4,drive:"rwd",gears:6,power:300,firstGear:6.5,cgFront:.5,health:2600,colors:[13112859]},garbage:{id:"garbage",label:"Haulmark",body:"truck",service:"garbage",beacon:!0,extra:"lift",length:8.2,width:2.5,height:3.5,wheelBase:4.6,wheelRadius:.52,mass:12e3,maxSpeed:29.5,reverseSpeed:5,accel:1,brake:6.6,grip:.66,steerMax:.43,lockRate:2.55,returnRate:3.4,drive:"rwd",gears:6,power:220,firstGear:6,cgFront:.5,health:2400,colors:[3112250]}},Q1=Object.keys(us);var sa={police:{slots:[["barL","red"],["barR","blue"],["headL","white"],["headR","white"]],phases:[[100,"barL headL"],[100,"headL"],[100,"barL headL"],[100,"headL"],[100,"barR headR"],[100,"headR"],[100,"barR headR"],[100,"headR"]]},ambulance:{slots:[["frontReds","red"],["rearReds","red"],["white","white"]],phases:[[150,"frontReds"],[150,""],[150,"frontReds"],[150,"rearReds white"],[150,""],[150,"rearReds white"]]},firetruck:{slots:[["barL","red"],["barR","red"],["sideL","red"],["sideR","red"],["white","white"]],phases:[[50,"barL sideR white"],[200,"barL sideR"],[50,"barR sideL white"],[200,"barR sideL"]]},garbage:{slots:[["beaconL","amber"],["beaconR","amber"]],phases:[[400,"beaconL"],[400,"beaconR"]]},towtruck:{slots:[["seg0","amber"],["seg1","amber"],["seg2","amber"],["seg3","amber"]],phases:[[150,"seg0"],[150,"seg1"],[150,"seg2"],[150,"seg3"]]}};for(let r in sa){let t=sa[r],e={};t.slots.forEach(([n],i)=>{e[n]=i}),t.all=(1<<t.slots.length)-1,t.masks=t.phases.map(([,n])=>n.split(" ").filter(Boolean).reduce((i,s)=>i|1<<e[s],0)),t.ticks=t.phases.map(([n])=>n/50),t.cycle=t.phases.reduce((n,[i])=>n+i,0),t.cycleTicks=t.cycle/50}var Vi=Math.PI/180,t_={cannon:{caption:"WATER",input:"hold",tank:20,refill:40,restart:.25,range:28,cone:35*Vi,turn:90*Vi,personLine:.9,craftLine:2,push:5,downT:3,hullT:1.5,score:150,steamT:4,craftForce:3e3,particles:40},treat:{caption:"TREAT",input:"tap",maxSpeed:2,range:8,time:2,cooldown:5,score:200,regen:.05},lift:{caption:"LIFT",input:"tap",maxSpeed:1.5,range:4,raise:1,tip:1,lower:1,binLock:300,score:50,cap:20,yardStop:2,yardScore:400,crushRange:4,crushMax:3,crushScore:20,crushTime:1},hook:{caption:"HOOK",release:"DROP",input:"tap",maxSpeed:1.5,range:6,cone:55*Vi,hintRange:18,maxMass:2600,targetSpeed:1,attachT:1,tapGap:1,lift:.35,hitch:.8,massShare:.6,topCap:26.8,releaseAngle:75*Vi,yardStop:2,score:300,policeStars:2}};var oa={sports:{x:.1,y:.95,z:-.3},muscle:{x:-.37,y:1.11,z:-.35},suv:{x:-.05,y:1.58,z:-.4},sedan:{x:-.23,y:1.19,z:-.34},police:{x:-.31,y:1.19,z:-.35},compact:{x:-.18,y:1.13,z:-.32},pickup:{x:.05,y:1.58,z:-.39}},aa={suv:1.92},b0={...Object.fromEntries(Object.entries(xe).map(([r,{base:t,label:e,color:n,factoryFinish:i,dims:s}])=>[r,{base:t,label:e,factoryFinish:i,colors:[n],feel:t,...oa[t]&&!s&&{eye:oa[t]},...aa[t]&&!s&&{height:aa[t]},...s}])),vesper:{eye:{x:.19,y:.99,z:-.3},factoryFinish:4,base:"sports",label:"Vesper GT",colors:[43708],power:278,length:4.73},outlaw:{eye:{x:-.44,y:1.1,z:-.35},factoryFinish:1,base:"muscle",label:"Outlaw 728",colors:[8850466],power:231,length:4.726},solstice:{eye:{x:-.28,y:1.12,z:-.33},base:"convertible",label:"Solstice RS",colors:[13914682],power:143,length:4.69}};function la(r){for(let[t,{base:e,...n}]of Object.entries(b0)){let i=r[e];r[t]={...i,...n,id:t}}}var hs={streetbike:{id:"streetbike",label:"Tern",body:"bike",length:2.15,width:.82,height:1.12,wheelBase:1.48,wheelRadius:.31,mass:260,maxSpeed:56,reverseSpeed:3,accel:7,brake:12.6,grip:1,gripLong:1.3,steerMax:.55,lockRate:5.5,returnRate:5,rollDeg:14,drive:"rwd",gears:6,power:85,firstGear:16,cgFront:.4,cgHeight:.16,health:650,feel:"bike",eye:{x:-.05,y:1.22,z:0},colors:[14173484,2056104,15790318,1776671,3116890,14725168]},sportbike:{id:"sportbike",label:"Merlin",body:"bike",length:2.08,width:.78,height:1.15,wheelBase:1.42,wheelRadius:.3,mass:215,maxSpeed:75,reverseSpeed:3,accel:10,brake:14.2,grip:1.15,gripLong:1.45,steerMax:.5,lockRate:5.5,returnRate:5,rollDeg:18,drive:"rwd",gears:6,power:130,firstGear:19,cgFront:.42,cgHeight:.14,health:600,feel:"bike",eye:{x:.1,y:1.15,z:0},colors:[13112862,1118740,1990600,15250959,1023634,15658732]}},r_=Object.keys(hs);var a_=Math.cos(35*Math.PI/180),l_=15*Math.PI/180;var gn={cycle:80,avenueGreen:40,avenueYellow:4,allRed1:2,streetGreen:28,streetYellow:4,allRed2:2},xn={cycle:100,mainGreen:56,mainYellow:4,allRed1:2,minorGreen:32,minorYellow:4,allRed2:2},u_={80:[gn.avenueGreen,gn.avenueYellow,gn.allRed1,gn.streetGreen,gn.streetYellow,gn.allRed2],100:[xn.mainGreen,xn.mainYellow,xn.allRed1,xn.minorGreen,xn.minorYellow,xn.allRed2]};var v0=2,S0=1,ca=6,ua=20,h_=((ua-ca)*60*v0+(24-ua+ca)*60*S0)/60;var A_=Math.PI/3;var R_=20*Math.PI/180,C_=170*Math.PI/180,I_=Math.PI+20*Math.PI/180,P_=Math.PI*2;var L_=Math.cos(35*Math.PI/180);var N_=new Uint8Array(0);var D_=new Uint8Array(0);var F_=new Float64Array(32),z_=new Float64Array(32);var A0=32768,O_=new Float64Array(A0);var U_=new Int32Array(64),k_=new Int32Array(64),B_=new Int32Array(64),H_=new Int32Array(64),G_=new Uint8Array(64);var V_=25*Math.PI/180;var W_=Math.cos(14*Math.PI/180);var q_=Math.cos(25*Math.PI/180);var X_=Math.cos(35*Math.PI/180);var Y_=new Uint8Array(4096);var cM=Math.cos(25*Math.PI/180);var uM=new Float32Array(0);var fM=Object.freeze({standard:Object.freeze({lockK:1,returnK:1,lockDeg:0,lockAdd:0,gripK:1,gainK:1,rollK:1,shapeK:1,arcShape:1.4,turnK:1,psK:1}),relaxed:Object.freeze({lockK:.7,returnK:.8,lockDeg:0,lockAdd:0,gripK:1,gainK:.7,rollK:1.3,shapeK:1.25,arcShape:1.6,turnK:.8,psK:0}),sharp:Object.freeze({lockK:1.25,returnK:1.2,lockDeg:40,lockAdd:4,gripK:1,gainK:1,rollK:.85,shapeK:.5,arcShape:1.2,turnK:1.1,psK:1.15})});var ee=(r,t,e,n,i,s,o,a,u,l,c,h)=>Object.freeze({turnG:r,steerK:t,yawTau:e,scrubK:n,rollK:i,pitchK:s,hbSlide:o,hbRate:a,hbRec:u,driftDeg:l,driftG:c,camLag:h}),R0=ee(1,1,.04,1,1,1,.6,2.2,.12,0,1.2,1),mM=Object.freeze({everyday:ee(1,1,.04,1,1,1,.6,2.2,.12,2,1.3,1),sports:ee(1.04,1.18,.028,.8,.7,.8,.58,2.6,.1,4,1.4,.85),muscle:ee(1,1,.04,1.1,1.1,1.25,.63,3,.2,10,.9,1.1),luxury:ee(1,.86,.05,.9,1.15,1.15,.56,1.9,.11,1.5,1.4,1.15),pursuit:ee(1.03,1.08,.034,.9,.85,.9,.6,2.4,.11,3,1.3,.95),suv:ee(1,.94,.044,1.15,1.15,1.2,.56,1.9,.13,1,1.4,1.2),pickup:ee(1,.86,.05,1.25,1.15,1.3,.56,1.8,.14,2.5,1.2,1.3),van:ee(.96,.82,.05,1.3,1.15,1.3,.54,1.7,.13,0,1.4,1.3),heavy:ee(.95,.8,.05,1.4,1.15,1.4,.54,1.6,.12,0,1.4,1.45),bus:ee(.95,.8,.05,1.4,1.15,1.4,.54,1.6,.12,0,1.4,1.5),bike:ee(1.05,1.3,.02,.3,1.6,.9,.54,2.8,.08,3,1.4,.8),service:R0}),gM=Object.freeze({...Object.fromEntries(Object.entries(xe).map(([r,t])=>[r,{compact:"everyday",sedan:"luxury",police:"pursuit"}[t.base]||t.base])),compact:"everyday",midsize:"everyday",sedan:"everyday",taxi:"everyday",crossover:"everyday",convertible:"luxury",nightheron:"luxury",solstice:"luxury",sports:"sports",ghostwake:"sports",vesper:"sports",muscle:"muscle",sunchaser:"muscle",outlaw:"muscle",police:"pursuit",suv:"suv",pickup:"pickup",crewcab:"pickup",tidewinder:"pickup",minivan:"van",van:"van",truck:"heavy",semi:"heavy",schoolbus:"bus",citybus:"bus",streetbike:"bike",sportbike:"bike"});var xM=Object.freeze({everyday:1,sports:.85,muscle:1.35,luxury:.8,pursuit:1,suv:.75,pickup:.85,van:.5,heavy:0,bus:0,service:0,bike:0});var _M=Math.PI/180;var fs=Object.freeze({minMph:11,softMph:35,softExp:1.5,bounce:.3,bounceFade:8,bounceMass:2600,carBounce:.35,bigMph:35,smokeAt:.35,heavyAt:.12,puffS:4});var vt={compact:{id:"compact",label:"Marlow",body:"sedan",length:4.63,width:1.76,height:1.43,wheelBase:2.7,wheelRadius:.32,mass:1350,maxSpeed:44.7,reverseSpeed:8,accel:3,brake:9.8,grip:.95,steerMax:.43,lockRate:3.3,returnRate:4.2,drive:"fwd",gears:5,power:58,firstGear:13,cgFront:.62,health:700,colors:[15658732,1776671,11120050,6054247,9313055,2837114,4151882,2068384,14705754,15254074]},sedan:{id:"sedan",label:"Brigham",body:"sedan",length:5.1,width:1.85,height:1.47,wheelBase:2.95,wheelRadius:.35,mass:1450,maxSpeed:51.4,reverseSpeed:9,accel:3.5,brake:10.1,grip:.95,steerMax:.48,lockRate:3.3,returnRate:4.2,drive:"fwd",gears:5,power:92,firstGear:14,cgFront:.6,health:900,colors:[1776671,15658732,11120050,4869973,1845828,5904928,7037010,4886480,14176314]},sports:{id:"sports",label:"Kestrel",body:"coupe",length:4.55,width:1.93,height:1.23,wheelBase:2.72,wheelRadius:.34,mass:1550,maxSpeed:70,reverseSpeed:10,accel:7,brake:11.3,grip:1.18,steerMax:.45,lockRate:3.8,returnRate:5,drive:"rwd",gears:6,power:220,firstGear:18,cgFront:.45,health:750,colors:[13112862,15658732,1118740,15250959,1990600,10133670,16734798,1226928,6958016,16742930]},ghostwake:{id:"ghostwake",label:"Ghostwake",body:"coupe",glow:4190428,pedSafe:!0,length:4.4,width:1.95,height:1.2,wheelBase:2.6,wheelRadius:.34,mass:1350,maxSpeed:77,reverseSpeed:10,accel:7.5,brake:11,grip:1.22,steerMax:.45,lockRate:3.8,returnRate:5,drive:"rwd",gears:6,power:260,firstGear:19.5,cgFront:.45,health:850,colors:[1023634]},muscle:{id:"muscle",label:"Redtail",body:"coupe",length:4.8,width:1.92,height:1.38,wheelBase:2.72,wheelRadius:.36,mass:1750,maxSpeed:61.5,reverseSpeed:9,accel:5,brake:10.6,grip:1,steerMax:.48,lockRate:3.3,returnRate:4.2,drive:"rwd",gears:5,power:215,firstGear:21,cgFront:.55,health:1e3,colors:[1118740,10688033,1916810,15658732,4872762,14182932,9080726,5578895,1352608,15775764]},pickup:{id:"pickup",label:"Fieldhand",body:"pickup",length:5.3,width:2,height:1.85,wheelBase:3.2,wheelRadius:.42,mass:2100,maxSpeed:44.7,reverseSpeed:8,accel:3,brake:9,grip:.85,steerMax:.47,lockRate:3,returnRate:3.8,drive:"awd",gears:5,power:112,firstGear:16,cgFront:.57,health:1100,colors:[15790318,15790318,11120050,1381914,9313055,2308700]},van:{id:"van",label:"Cartway",body:"van",length:5.95,width:2.03,height:2.1,wheelBase:3.3,wheelRadius:.38,mass:2500,maxSpeed:40.2,reverseSpeed:7,accel:2.4,brake:8.7,grip:.82,steerMax:.45,lockRate:2.8,returnRate:3.6,drive:"fwd",gears:4,power:100,firstGear:12,cgFront:.58,health:1100,colors:[15790318,15790318,11120050,6054247,1845828,1381914]},taxi:{id:"taxi",label:"Brigham Cab",body:"sedan",length:5.1,width:1.85,height:1.47,wheelBase:2.95,wheelRadius:.35,mass:1500,maxSpeed:51.4,reverseSpeed:9,accel:3.5,brake:10.1,grip:.95,steerMax:.48,lockRate:3.3,returnRate:4.2,drive:"fwd",gears:5,power:92,firstGear:14,cgFront:.6,health:900,colors:[15906831]},police:{id:"police",label:"Brigham Patrol",body:"sedan",police:!0,length:5.1,width:1.9,height:1.46,wheelBase:2.95,wheelRadius:.34,mass:1700,maxSpeed:60.4,reverseSpeed:10,accel:4.5,brake:9.6,grip:1.05,steerMax:.49,lockRate:3.6,returnRate:4.5,drive:"awd",gears:6,power:140,firstGear:21,cgFront:.56,health:1200,colors:[1184533]},truck:{id:"truck",label:"Stockman",body:"truck",length:7.6,width:2.4,height:3.3,wheelBase:4.5,wheelRadius:.5,mass:7500,maxSpeed:31.3,reverseSpeed:6,accel:1.3,brake:7.4,grip:.7,steerMax:.42,lockRate:2.6,returnRate:3.4,drive:"rwd",gears:6,power:190,firstGear:6.5,cgFront:.5,health:2e3,colors:[15658732,15658732,1851253,9313055,3103290,1381914]}};function ds(r,t,e,n,i){let s=vt[r];return Object.assign({},s,{id:t,label:e,power:Math.round(s.power*n),reward:!0},i)}var C0={length:4.8,width:1.95,height:1.35,wheelBase:2.85,wheelRadius:.36,mass:1700},I0={length:4.6,width:1.85,height:1.45,wheelBase:2.75,wheelRadius:.33,mass:1450};vt.sunchaser=ds("muscle","sunchaser","Sunchaser",1.08,{...C0,maxSpeed:64,grip:1.05,brake:10,colors:[16734751]});vt.tidewinder=ds("pickup","tidewinder","Tidewinder",1.15,{maxSpeed:49,grip:.92,brake:9.6,firstGear:20,health:1400,colors:[2067082]});vt.nightheron=ds("sedan","nightheron","Night Heron",1.4,{...I0,maxSpeed:58,grip:1.05,brake:9.6,colors:[1710638]});function ps(r,t,e,n,i,s,o){return Object.assign({},vt[r],{id:t,label:e,body:n,colors:o,eye:s},i)}vt.midsize=ps("sedan","midsize","Avenel","sedan",{length:4.9,width:1.86,height:1.45,wheelBase:2.83,wheelRadius:.345,mass:1500},{x:-.39,y:1.17,z:-.34},[15658732,1776671,11120050,6054247,2045270,9313055,7035466,2792074,13154528]);vt.suv=ps("pickup","suv","Tallgrass","suv",{length:5.35,width:2.06,height:1.72,wheelBase:3.07,wheelRadius:.41},{x:-.15,y:1.44,z:-.4},[1184533,15658732,7106934,2765890,4856864,11777722,8374441,14254138,2823752,15986662,11047274,1006179]);vt.crewcab=ps("pickup","crewcab","Ironbark","pickup",{length:5.9,width:2.03,height:1.95,wheelBase:3.68,wheelRadius:.41},{x:-.21,y:1.68,z:-.4},[15790318,1381914,9409689,8000534,2308700,5199174]);function _n(r,t,e,n,i,s,o){return Object.assign({},vt[r],{id:t,label:e,body:n,colors:s},i,o||{})}vt.crossover=_n("sedan","crossover","Sandpiper","crossover",{length:4.75,width:1.88,height:1.7,wheelBase:2.75,wheelRadius:.37,mass:1750},[15658732,1776671,11120050,6054247,2837114,8002080,7037010,3844296,15764074]);vt.convertible=_n("sedan","convertible","Shoreline","coupe",{length:4.95,width:1.88,height:1.4,wheelBase:2.85,wheelRadius:.35,mass:1750},[15658732,10688033,1776671,3043248,15260080,10133670,2080696,16738906,16115400]);vt.minivan=_n("van","minivan","Homestead","van",{length:5.18,width:1.99,height:1.78,wheelBase:3.03,wheelRadius:.36,mass:2050},[15658732,11120050,1776671,6054247,1845828,5904928]);vt.semi=_n("truck","semi","Plainsman","truck",{length:6.8,width:2.5,height:3.25,wheelBase:3.9,wheelRadius:.52,mass:8500},[15658732,9313055,1851253,1381914,6054247,3103290]);vt.schoolbus=_n("truck","schoolbus","Larkfield","bus",{length:11.6,width:2.44,height:3.05,wheelBase:6.4,wheelRadius:.5,mass:12e3},[15905792],{steerMax:.59});vt.citybus=_n("truck","citybus","Crosstown","bus",{length:12.2,width:2.59,height:3.2,wheelBase:7.2,wheelRadius:.5,mass:13500},[15921902],{steerMax:.59});var P0=5.5,L0=5,ha={compact:{grip:.83,gripLong:1.011,rollDeg:4.5,steerMax:.607,power:79,brake:9.99},midsize:{grip:.84,gripLong:1.012,rollDeg:4.5,steerMax:.603,power:107,brake:10},sedan:{grip:.82,gripLong:.97,rollDeg:5,steerMax:.591,power:106,brake:9.58},taxi:{grip:.82,gripLong:.97,rollDeg:5,steerMax:.591,power:109,brake:9.59},police:{grip:.88,gripLong:1.013,rollDeg:4,steerMax:.593,power:153,brake:10.01},crossover:{grip:.8,gripLong:.971,rollDeg:5.5,steerMax:.605,power:117,brake:9.59},suv:{grip:.76,gripLong:.933,rollDeg:6,steerMax:.628,power:150,brake:9.21},crewcab:{grip:.74,gripLong:.933,rollDeg:6,steerMax:.623,power:150,brake:9.21},pickup:{grip:.74,gripLong:.898,rollDeg:6,steerMax:.617,power:140,brake:8.87,wheelBase:3.12},muscle:{grip:.95,gripLong:1.16,rollDeg:3.5,steerMax:.581,power:222,brake:11.46},sports:{grip:1.03,gripLong:1.282,rollDeg:2.5,steerMax:.582,power:267,brake:12.66},convertible:{grip:.85,gripLong:1.014,rollDeg:4.5,steerMax:.589,power:139,brake:10.01},minivan:{grip:.78,gripLong:.971,rollDeg:5.5,steerMax:.636,power:141,brake:9.6},van:{grip:.72,gripLong:.899,rollDeg:6,steerMax:.638,power:138,brake:8.88},truck:{grip:.62,gripLong:.737,rollDeg:5,steerMax:.655,power:234,brake:7.28},semi:{grip:.55,gripLong:.622,rollDeg:4,steerMax:.507,power:211,brake:6.14},schoolbus:{grip:.52,gripLong:.658,rollDeg:5,steerMax:.695,power:265,brake:6.5},citybus:{grip:.52,gripLong:.658,rollDeg:5,steerMax:.602,power:274,brake:6.5}};for(let r in ha)Object.assign(vt[r],ha[r]);for(let r in vt)Object.assign(vt[r],{lockRate:P0,returnRate:L0});var fa={compact:[-.18,1.13,-.32],midsize:[-.32,1.17,-.34],police:[-.31,1.19,-.35],taxi:[-.31,1.2,-.34],crossover:[-.22,1.41,-.35],muscle:[-.36,1.1,-.34],sports:[.27,.99,-.32],convertible:[-.35,1.12,-.34],minivan:[.05,1.44,-.38],van:[.43,1.62,-.41],truck:[1.13,2.08,-.48],semi:[.29,2.56,-.5],schoolbus:[4.47,1.96,-.53],citybus:[4.76,2.12,-.57],pickup:[.05,1.58,-.39]};for(let r in fa){let[t,e,n]=fa[r];vt[r].eye={x:t,y:e,z:n}}Object.assign(vt,us,hs,{police:Object.assign(vt.police,{siren:!0})});la(vt);var iy=11/2.23694;var ry=fs.softMph/2.23694;var sy=fs.bigMph/2.23694;var N0=4;var Wi={arcade:{planted:!0,lat:[1.6,1.25],latV:[35,75],lockDeg:40,lockV:[15,25],yawTau:.04,plantK:2,lockRate:18,returnRate:16,knockTau:.08,knockK:.45,hbSlide:.6,hbRate:2.2,hbV:[3,8],hbCourse:.85,hbDrag:.3,hbRec:.12,hbRecMin:.5,psIn:.6,psV:[23,30],psSlide:.17,psRate:1.2,psCourse:1.15,psDrag:.55},sim:{planted:!1,lat:[1,1],latV:[30,60],cal:[1.04,1.04],fall:.2,ask:1.15,use:1.15,yawK:1.2,yawFirm:3,squeal:.9}},oy=Object.freeze({force:1.7,grip:1.7,steer:.8});var ay=Object.freeze({k:12,min:.1,kIn:30,in:.25});var ly=Wi.arcade,cy=Wi.sim.fall;var da=2.23694,uy=5/12,hy=Wi.arcade.latV[0]/da,fy=Wi.arcade.latV[1]/da;var dy=Object.freeze({gripK:1.6,apF:.11,apR:.095,heavyAp:.02,fall:.12,relax:.3,lockDeg:40,kinV:7,loadSens:.15,rollFront:.6,latLag:8,ask:1.04,turnK:8,lockRate:14,returnRate:16,escK:15,escBeta:.08,escBetaK:40,rearKeep:.2,escHold:.8,counter:.6,betaAllow:.06,squeal:.85,rollK:.95,pitchK:1,rollHz:1.35,rollZeta:.42,cornerIn:.55,cornerR:3.5,cornerUse:.85,cornerDecel:1.1,cornerV0:4,cityGrip:.6,cityV0:13.5,cityV1:25,hbYaw:3,hbV:6,hbK:10});var py=N0+4;var my=15/2.23694,gy=70/2.23694;var xy=[0,.4,-.4,.8,-.8,1.2,-1.2,Math.PI/2,-Math.PI/2,Math.PI];var _y=10/2.23694;var My=new Float64Array(4),yy=new Float64Array(4),by=new Float64Array(4);globalThis.onmessage=({data:r})=>{let t;try{t=ra(vt[r.carSpec])}catch{globalThis.postMessage(null);return}globalThis.postMessage(t.pack,t.buffers)};
/*! Bundled license information:

three/build/three.core.js:
three/build/three.module.js:
  (**
   * @license
   * Copyright 2010-2026 Three.js Authors
   * SPDX-License-Identifier: MIT
   *)
*/
