# Closed indexed meshes

Use `["poly", verticesXYZmm, triangles]` for one welded shell. Each triangle lists three zero-based vertex indices in counterclockwise order as seen from outside. Keep open sheets and cloth on the existing `mesh` path.

This Studio part row raises the top of a tapered fin 4 mm along +Z. Add it with a defined `bronze` finish.

```json
["fin", "bronze", ["stack",
  ["poly",
    [[0,0,0],[24,1,0],[4,19,0],[2,1,9],[18,3,9],[6,17,9]],
    [[0,2,1],[3,4,5],[0,1,4],[0,4,3],[1,2,5],[1,5,4],[2,0,3],[2,3,5]]
  ],
  [["extrudeFace",1,4]]
]]
```

In Workshop, append `"steps":[["extrudeFace",1,2]]` with `edit` on `fin` to raise that same cap another 2 mm. Select one triangle per step and use a positive distance in millimetres. All face edits must precede other modifiers.

- The cap keeps the face index. Three vertices append in winding order. Six side triangles append in pairs, following edges AB, BC, CA. All previous vertices and unselected faces retain their indices. In this example the first side pair is 8 and 9.
- Use indices from the recipe at the current step. Preview density leaves these selections intact. Later modifiers and UV projection can split or reorder exported vertices. Keep the Studio recipe for further edits.
- Validation checks the original shell and each extrusion at GLB coordinate precision. Open edges, inconsistent winding, disconnected fans or shells, unused or coincident points, collapsed faces and detected self-intersections fail. These floating-point checks cover this part only, before subsequent modifiers. Inspect fit against nearby parts separately.
- The stack shares its limits of 64 operations, 250,000 triangles and four million work samples. Dense, overlapping triangle bounds can exhaust the intersection budget sooner. Split separate shells into separate parts.

## Precision edits

- `["bevelVertex",3,2]` clips vertex 3 at a depth of 2 mm along the local area-weighted normal.
- `["bevelEdge",0,1,1]` cuts the edge joining vertices 0 and 1 at a depth of 1 mm along the bisector of its two outward face normals. Both bevels require a convex feature. Pick a shallower depth if the plane reaches another vertex. Existing selected vertices move onto the new flat cap.
- `["loopCut",[0,0,1],5,1.15]` cuts the shell at Z = 5 mm, then flares the new ring by 15% around the mean of its split points. The direction is normalized. The signed plane offset is measured from the model origin. Scale is optional and defaults to 1. This is a plane cut across a triangle shell. A plane through any vertex or more than one loop is ambiguous and rejected.
- `["insetFace",3,0.7]` shrinks the cap of face 3 around its center to 70% and adds a border in the original plane. `["bevelFace",3,2,0.7]` also lifts the cap by 2 mm. Both preserve the selected index like extrusion.

In Workshop, discover `poly`, create its example, then edit `piece` with these steps.

```json
{"id":"piece","steps":[["bevelVertex",3,2],["loopCut",[0,0,1],5,1.15]]}
```

Use `inspect` with `{"id":"piece","face":0}` to see the triangle's three current vertex IDs and rest positions in millimetres. This selection requires a poly with topology edits only and no UV chart splits. The compiler validates each edit before applying the next one. Reuse the original revision if a selection is lost.

Each loop or chamfer adds one shared vertex per crossed edge. Inside a split triangle, name its isolated corner A and the others B and C in winding order. Split AB at M, AC at N. The original face ID now refers to AMN. The other two faces MBC and MCN append in original triangle order. New vertex IDs follow first encounter of M then N among those splits. Untouched triangles keep their IDs.
