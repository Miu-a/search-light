uniform sampler2D tex;
uniform float width;
uniform float height;
uniform float targetWidth;
uniform float targetHeight;
uniform float radius;

void main() {
    vec2 st = cogl_tex_coord_in[0].st;
    vec2 size = vec2(width, height);
    vec2 target = vec2(targetWidth, targetHeight);
    // Clutter pads the texture, two thirds of it on the left and top
    vec2 pos = st * target - (target - size) * 2.0 / 3.0;
    vec2 corner = abs(pos - size * 0.5) - size * 0.5 + radius;
    float outside = length(max(corner, 0.0))
        + min(max(corner.x, corner.y), 0.0) - radius;
    cogl_color_out = texture2D(tex, st) * clamp(0.5 - outside, 0.0, 1.0);
}
