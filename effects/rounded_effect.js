import GObject from 'gi://GObject';
import { ShaderEffect } from './shader_effect.js';

/// Cuts the corners of an actor whose content ignores the CSS border radius.
export const RoundedEffect = GObject.registerClass(
  {},
  class SearchLightRoundedEffect extends ShaderEffect {
    static shaderFile = 'rounded_effect.glsl';

    _init(params) {
      super._init(params);
      this.radius = 0;
      this.loadShader();
    }

    vfunc_paint_target(...args) {
      const scale = this.actor.get_resource_scale();
      const [, targetWidth, targetHeight] = this.get_target_size();
      const uniforms = {
        width: this.actor.width * scale,
        height: this.actor.height * scale,
        targetWidth,
        targetHeight,
        radius: this.radius * scale,
      };
      this.set_uniform_value('tex', 0);
      for (const [name, value] of Object.entries(uniforms)) {
        // GJS passes a whole number as an integer, which a float uniform rejects
        this.set_uniform_value(name, value + 1e-4);
      }
      super.vfunc_paint_target(...args);
    }
  },
);
