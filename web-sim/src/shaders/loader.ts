// Splits a "//#VERTEX ... //#FRAGMENT ..." GLSL file and prefixes the shared helpers.
import common from './common.glsl?raw';

export interface ShaderPair {
  readonly vertexShader: string;
  readonly fragmentShader: string;
}

export function loadShader(source: string): ShaderPair {
  const v = source.indexOf('//#VERTEX');
  const f = source.indexOf('//#FRAGMENT');
  if (v < 0 || f < 0 || f < v) throw new Error('shader must contain //#VERTEX then //#FRAGMENT');
  const vertex = source.slice(v + '//#VERTEX'.length, f);
  const fragment = source.slice(f + '//#FRAGMENT'.length);
  // three's <common> chunk (needed by logdepthbuf) must precede our helpers when included.
  const withCommon = (body: string) => {
    const marker = '#include <common>';
    return body.includes(marker) ? body.replace(marker, `${marker}\n${common}`) : `${common}\n${body}`;
  };
  return { vertexShader: withCommon(vertex), fragmentShader: withCommon(fragment) };
}
