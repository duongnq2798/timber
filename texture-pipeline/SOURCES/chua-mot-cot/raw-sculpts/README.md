# Raw Meshy sculpt sources (local only)

Place the Meshy low-poly downloads here before running `make sculpts`:

- `ridgeOrnament_low_poly.glb` — Luong long chau nguyet roof ridge sculpture (Meshy, low-poly)
- `dauDao_low_poly.glb` — corner roof-tip sculpture (Meshy, low-poly)

The `*_low_poly.glb` files are preferred; the pipeline falls back to
`ridgeOrnament.glb` / `dauDao.glb` when the low-poly files are absent.

These files are large raw downloads (tens of MB) and are gitignored via
`.gitignore` (`raw-sculpts/*.glb`, `*.obj`, `*.fbx`). Only the normalized,
size-bounded GLBs under `public/models/chua-mot-cot/heritage/` are committed.

Run:

```bash
cd texture-pipeline && make sculpts && make sculpts-sync
```
