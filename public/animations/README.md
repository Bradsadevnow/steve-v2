# VRMA Animation Overrides

Drop `.vrma` (VRM Animation 1.0) files here using the pose ID as the filename:

- `neutral.vrma`
- `happy.vrma`
- `thinking.vrma`
- `confused.vrma`
- `scared.vrma`
- `excited.vrma`
- `speaking.vrma`
- `laughing.vrma`
- `annoyed.vrma`

When a matching `.vrma` file is present, the `/stage` runtime automatically loads it with `@pixiv/three-vrm-animation` and crossfades to it. Any pose without a `.vrma` file uses the built-in procedural posture and secondary motion layers automatically.
