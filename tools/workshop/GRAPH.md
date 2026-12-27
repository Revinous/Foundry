# Procedural graphs in the Creative SDK

Use `discover` with query `graph` and pass the example as `program` to `create`. The example creates thirteen beads on a cubic Bézier curve. Set `params` to `{"rise":40}` on an `edit` of `bead-5`. Eleven interior beads move, the two endpoints stay fixed, and the seeded depth variation is unchanged. Inspect `source` to see the saved program and evaluated Studio recipe. Keep the authoring journal for the editable controls. GLB contains the evaluated scene.

A smaller example builds five components from the same graph.

```json
{
  "version": 1,
  "params": {"spacing": 12},
  "materials": {"gold": ["#c68845", 0.84, 0.28]},
  "graph": {
    "x": ["*", {"$var":"i"}, {"$var":"spacing"}],
    "center": ["vec", {"$node":"x"}, 0, 0]
  },
  "parts": [{
    "repeat": 5, "index": "i",
    "parts": [
      [{"$id":["stud-",{"$var":"i"}]}, "gold", ["box",{"$node":"center"},[5,3,5]]]
    ]
  }]
}
```

## Nodes and sockets

Define a node as `[operation, ...inputs]`. Each input accepts a finite scalar, a literal three-number vector, a `$var` reference to a parameter or active loop index, or a `$node` reference to another node. Forward edges work. A reference can also feed a Studio template, a repeat count or an inline expression. Evaluation caches shared branches only within a single template and variable scope.

| Operation | Inputs | Result |
|---|---|---|
| `+`, `-`, `*`, `/`, `%`, `pow`, `min`, `max`, `atan2` | Two scalars | Scalar |
| `abs`, `floor`, `ceil`, `round`, `sqrt`, `sin`, `cos`, `rad` | Scalar | Scalar. Trig uses radians. `rad` converts degrees. |
| `random` | Unsigned 32-bit seed and index | Reproducible scalar in [0,1) |
| `vec` | Three scalars | Vector |
| `x`, `y`, `z`, `length` | Vector | Scalar |
| `unit` | Nonzero vector | Unit vector |
| `add`, `sub`, `cross` | Two vectors | Vector |
| `dot` | Two vectors | Scalar |
| `scale` | Vector, scalar | Vector |
| `bezier` | Four vector controls, scalar t in [0,1] | Cubic curve point |
| `closestSegment` | Query point and two distinct endpoint vectors | Nearest point on the closed segment, including either endpoint |
| `falloff` | Point, center, positive scalar radius | Smooth influence from 1 at the center to 0 at and beyond the radius |
| `call` | Subgraph name, then positional inputs | Type of the subgraph's `out` node |

## Shape a local area

The discovered ribbon samples each bead's curve position against a vertical guide. The nearest point drives a smooth influence with a rounded end at each tip. Width increases by up to one unit near the guide. With the original ribbon, edit `bead-5` using `{"reach":6}` as the parameters. Four beads narrow while the center bead retains its maximum width and the outer eight stay outside the field. All thirteen retain their positions.

```json
{
  "axis": ["closestSegment", {"$node":"center"}, [0,-64,0], [0,64,0]],
  "weight": ["falloff", {"$node":"center"}, {"$node":"axis"}, {"$var":"reach"}],
  "width": ["+", 1, {"$node":"weight"}]
}
```

To use a spherical field, replace the reference to `axis` with a fixed vector. All inputs use the same coordinate space and units. The field uses Euclidean distance and cubic smoothstep, so the slope reaches zero at the center and boundary. Both operations use supplied coordinates only. They cannot inspect a live mesh or infer the transform of an animated object.

## Reuse a subgraph

Declare `subgraphs` alongside `graph`. For example, the following fragment transforms the same vector at two scales.

```json
{
  "subgraphs": {
    "stretch": {
      "inputs": [["v","vec3"],["factor","scalar"]],
      "graph": {"out":["scale",{"$var":"v"},{"$var":"factor"}]}
    }
  },
  "graph": {
    "a": ["call","stretch",[1,2,3],4],
    "b": ["call","stretch",{"$node":"a"},2]
  }
}
```

Each call has private variables. Supply any outer parameters or indices explicitly. A graph may call another subgraph. Recursive calls and cyclic edges fail before expansion. The interpreter limits each program to 128 total nodes including subgraph bodies, 16 inputs per subgraph and the same bounded work and output as other Workshop programs. Each call consumes that budget. Parameter changes retain the existing membership, material and joint constraints. Failed edits leave the previous revision untouched.

Run `node --test --test-concurrency=1 test/workshop-graph.test.mjs` with a compiled Foundry checkout to exercise discovery, graph compilation, rejected operations and saved-scene replay.
