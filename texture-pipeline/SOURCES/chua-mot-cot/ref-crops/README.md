# Reference crops

Crop straight-on, overcast-light patches of the real Chùa Một Cột photograph
(`timber/docs/real-chua-mot-cot-reference.jpg`) into this folder, one per
material, before running `make calibrate`:

- `lim_wood.jpg`
- `lime_plaster.jpg`
- `terracotta_tile.jpg`
- `limestone.jpg`
- `glazed_green.jpg`
- `brick_tread.jpg`

The evaluation gate 5 compares the mean CIE Lab of each calibrated albedo with
`ref-crops/<id>.jpg` (or the `targetLab` declared in `materials.yaml` when a
crop is absent).
