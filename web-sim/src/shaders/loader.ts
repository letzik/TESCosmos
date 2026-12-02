// Splits a "//#VERTEX ... //#FRAGMENT ..." GLSL file and prefixes the shared helpers.
import common from './common.glsl?raw';

export interface ShaderPair {
  readonly vertexShader: string;
  readonly fragmentShader: string;
}

/** extras: additional GLSL chunks after the common helpers (fragment stage; vertex stage too if `vertexExtras`). */
export function loadShader(source: string, extras: readonly string[] = [], vertexExtras: readonly string[] = []): ShaderPair {
  const v = source.indexOf('//#VERTEX');
  const f = source.indexOf('//#FRAGMENT');
  if (v < 0 || f < 0 || f < v) throw new Error('shader must contain //#VERTEX then //#FRAGMENT');
  const vertex = source.slice(v + '//#VERTEX'.length, f);
  const fragment = source.slice(f + '//#FRAGMENT'.length);
  // three's <common> chunk (needed by logdepthbuf) must precede our helpers when included.
  const withCommon = (body: string, chunks: readonly string[]) => {
    const marker = '#include <common>';
    const lib = [common, ...chunks].join('\n');
    return body.includes(marker) ? body.replace(marker, `${marker}\n${lib}`) : `${lib}\n${body}`;
  };
  return { vertexShader: withCommon(vertex, vertexExtras), fragmentShader: withCommon(fragment, extras) };
}
