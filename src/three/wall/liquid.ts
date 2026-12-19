/**
 * Optical contact print. The background, neighbours, print and light all come
 * from the local transmission buffer; no baked copy of the image is sampled.
 */
export const liquidFunctions = /* glsl */ `
  uniform vec2 glassView;
  uniform vec2 printHalfSize;
  varying vec3 eyeInGlass;

  vec3 splitRay(sampler2D plate, vec2 center, vec2 ray, float fringe, float lod) {
    vec2 at=center+ray;
    vec2 split=ray*fringe;
    return vec3(
      textureLod(plate,at-split,lod).r,
      textureLod(plate,at,lod).g,
      textureLod(plate,at+split,lod).b
    );
  }

  float stripLight(float distanceFromLamp,float width) {
    float q=distanceFromLamp/max(.0001,width);
    return exp(-q*q);
  }

  // Local rectangular light sources, reflected by the convex edge normal.
  vec3 studioReflection(vec3 ray,vec2 p) {
    vec3 d=normalize(ray+vec3(.26*p,0.));
    float a=dot(d,vec3(.636,.742,.211));
    float b=dot(d,vec3(-.771,.302,.561));
    float key=stripLight(a-.28,.134)+1.65*stripLight(a-.36,.023);
    float rim=stripLight(b+.46,.126)+1.7*stripLight(b-.843,.032);
    float window=stripLight(d.x+.51,.054)*smoothstep(-.78,.4,d.y);
    return vec3(.73,.904,1.)*(key+window)+vec3(1.,.888,.697)*rim;
  }
`

export const liquidGlass = /* glsl */ `
  vec2 uv=gl_FragCoord.xy/transmissionSamplerSize;
  vec2 center=vCover-vec2(.103,1.85);
  vec2 p=center/vec2(2.067,1.62);
  vec2 margin=vec2(2.067,1.62)-abs(center);
  // The clear flat is surrounded by a continuous rolled return. Blend opposing
  // mitres over a small area rather than leaving a hard crease in the reflection.
  float m=min(margin.x,margin.y);
  float w=.235;
  vec2 q=max(vec2(0.),w-margin);
  float mixX=smoothstep(-.166,.166,margin.y-margin.x);
  vec2 grad=mix(q,vec2(mixX,1.-mixX),smoothstep(.1,.224,m));
  vec2 axis=sign(center)*normalize(grad);
  float corner=2.*abs(axis.x*axis.y)*(1.-smoothstep(.096,.226,m));
  float dEdge=mix(m,w-length(q),.72*(1.-smoothstep(.13,.235,m)));
  float px=clamp(fwidth(dEdge),.00025,.026);
  float d=max(0.,dEdge);
  float t=clamp(1.-d/.183,0.,1.);
  float slope=t*t*(1.65-.65*t);
  vec3 eye=normalize(eyeInGlass+vec3(glassView*vec2(-.36,.3),0.));
  vec3 lensNormal=normalize(vec3(axis*slope+p*.032,max(.28,1.-slope*.72)));
  vec3 reflected=reflect(-eye,lensNormal);
  vec3 refracted=refract(-eye,lensNormal,1./1.49);
  float cosTheta=clamp(dot(lensNormal,eye),0.,1.);
  float fresnel=.038+.962*pow(1.-cosTheta,5.);
  vec2 dx=dFdx(vCover),dy=dFdy(vCover);
  float det=dx.x*dy.y-dx.y*dy.x;
  mat2 toPixels=mat2(dy.y,-dx.y,-dy.x,dx.x)*sign(det)/max(abs(det),.00000001);
  mat2 toUV=mat2(toPixels[0]/transmissionSamplerSize,toPixels[1]/transmissionSamplerSize);
  // At oblique angles the projection of the print is offset from the cover.
  // Use the actual eye rather than the interactive softbox offset here.
  vec2 gateHit=center-eyeInGlass.xy*(.062-.006)/max(.12,eyeInGlass.z);
  vec2 imageGap=abs(gateHit)-printHalfSize;
  float contact=max(imageGap.x,imageGap.y);
  float aa=clamp(fwidth(contact),.0005,.02);
  float mask=1.-smoothstep(-aa*.5,aa*.5,contact);

  vec3 original=textureLod(transmissionSamplerMap,uv,0.).rgb;
  vec3 developed=mix(outgoingLight,original,mix(.94,.16,archiveQuality));
  developed=mix(developed,original,reveal);
  // A short primary path samples the actual background, with a longer second
  // path along the polished edge. The displaced return picks up neighbouring
  // colours from the nearest point INSIDE the photo even for portrait images.
  vec2 air=toUV*(refracted.xy*(.095+.258*slope)+axis*.027);
  vec3 gel=splitRay(transmissionSamplerMap,uv,air,.034+.061*slope,1.83-.92*slope);
  vec2 reflectedHit=gateHit-sign(gateHit)*(1.46*max(imageGap,vec2(0.))+.026);
  vec2 internal=reflectedHit-(axis*.13+refracted.xy*.11)*slope;
  vec2 path=toUV*(clamp(internal,-printHalfSize+.006,printHalfSize-.006)-gateHit);
  float bounceLod=1.3+clamp(contact*8.,0.,4.7);
  vec3 bounce=splitRay(transmissionSamplerMap,uv,path,min(.05,1.3/max(1.,length(path*transmissionSamplerSize))),bounceLod);
  vec3 farSide=splitRay(transmissionSamplerMap,uv,toUV*(axis*(.12+.28*slope)),.032,1.);
  float pupil=stripLight(dEdge-.067,.033+.017*corner);
  float window=clamp(1.-.7*archiveWarmth,0.,1.);
  // A long internal path retains the hue of the print, never a legible
  // second image in the wider cinema and portrait margins.
  float attenuation=1.-smoothstep(.18,.43,contact);
  gel=mix(gel,bounce,(.016+.36*pupil+.132*corner)*(.5+.5*window)*attenuation);
  gel=mix(gel,farSide,.75*smoothstep(.61,1.,slope));
  // A near-parallel dot can exceed one by an ulp. Keep the lobe inside
  // [0,1] so even the unmixed parts of the pane stay finite on mobile GPUs.
  float angle=clamp(dot(axis,normalize(vec2(-.84,.73)+glassView*.55)),-1.,1.);
  float sideGrad=.5+.5*sin(dot(p,vec2(3.6,-1.5))+eye.x*3.+eye.y*4.);
  vec2 lobe=.5+vec2(.5,-.5)*angle;
  vec2 energy=lobe*lobe*lobe;
  float highlight=mix(energy.y,energy.x,sideGrad);
  // Sky and gold bounce at opposite critical angles. A thin prismatic spectrum
  // only reaches the rim of the cover. The image area remains achromatic.
  vec3 ice=vec3(.53,.82,1.);
  vec3 rim=mix(vec3(1.,.797,.561),ice,.5+.5*angle);
  vec3 specular=studioReflection(reflected,p);
  float crest=stripLight(dEdge-.018,.003+px*.47);
  float focus=stripLight(dEdge-.118+.032*sideGrad,.008+px*.88);
  float dark=stripLight(dEdge-.037,.016+.012*corner);
  float scatter=1.-smoothstep(.0,.235,d);
  gel*=(1.-dark*mix(.52,.265,archiveWarmth))*(1.-.267*archiveWarmth*scatter);
  gel+=rim*(.006+scatter*.027+crest*(.063+1.43*highlight)+focus*.65*highlight);
  gel+=specular*(.021+.24*slope+.48*fresnel)*(.17+.83*sideGrad);
  gel+=rim*corner*scatter*(.022+.225*highlight);
  gel+=ice*(.005+.032*archiveWarmth)*smoothstep(.07,.22,d);
  gel*=.32+.68*smoothstep(-.005,.037,contact);
  gel+=bounce*(1.-smoothstep(.0,.088,contact))*.086;
  outgoingLight=mix(gel,developed,mask);
  // A moving reflection of the high strip box stops at the anti-reflection
  // coating when the print is revealed. Projected footage gets no added veil.
  float edge=dot(p,vec2(.72,-.4))-dot(eye.xy,vec2(.47,.28));
  float broad=smoothstep(-1.15,-.52,edge)*(1.-smoothstep(-.49,-.458,edge));
  float flare=.042*broad+.019*stripLight(edge+.502,.02)+.021*stripLight(edge-.78,.19);
  float sheen=(1.-reveal)*pow(max(abs(p.x),abs(p.y)),1.8);
  outgoingLight+=(.018*specular+flare*ice)*sheen;
`
