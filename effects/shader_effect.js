import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';

const EFFECTS_DIR = GLib.path_get_dirname(
  GLib.filename_from_uri(import.meta.url)[0],
);

const PASSTHROUGH = `uniform sampler2D tex;
void main() {
  cogl_color_out = texture2D(tex, cogl_tex_coord_in[0].st);
}`;

const sources = new Map();

const sourceFor = (klass) => {
  if (!sources.has(klass)) {
    let source = PASSTHROUGH;
    try {
      const path = GLib.build_filenamev([EFFECTS_DIR, klass.shaderFile]);
      source = new TextDecoder().decode(GLib.file_get_contents(path)[1]);
    } catch (e) {
      console.error(`[search-light] cannot load shader ${klass.shaderFile}: ${e}`);
    }
    sources.set(klass, source);
  }
  return sources.get(klass);
};

const splitMain = (source) => {
  const start = source.search(/void\s+main\s*\(\s*(void)?\s*\)\s*\{/);
  const open = source.indexOf('{', start);
  const close = source.lastIndexOf('}');
  if (start < 0 || close < open) return null;
  return {
    declarations: source.slice(0, start),
    body: source.slice(open + 1, close),
  };
};

const snippetFor = (source) => {
  const parts = splitMain(source) ?? splitMain(PASSTHROUGH);
  const snippet = Cogl.Snippet.new(
    Cogl.SnippetHook.FRAGMENT,
    `${parts.declarations}\nvoid search_light_main() {${parts.body}}\n`,
    null,
  );
  snippet.set_replace('search_light_main();');
  return snippet;
};

class LegacyShaderEffect extends Clutter.ShaderEffect {
  loadShader() {
    this.set_shader_source(sourceFor(this.constructor));
  }
}

class SnippetShaderEffect extends Clutter.ShaderEffect {
  loadShader() {}

  vfunc_get_static_snippet() {
    try {
      return snippetFor(sourceFor(this.constructor));
    } catch (e) {
      console.error(`[search-light] shader snippet failed: ${e}`);
      return snippetFor(PASSTHROUGH);
    }
  }
}

export const ShaderEffect = GObject.registerClass(
  'set_shader_source' in Clutter.ShaderEffect.prototype
    ? LegacyShaderEffect
    : SnippetShaderEffect,
);
