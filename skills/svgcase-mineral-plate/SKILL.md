---
name: svgcase-mineral-plate
description: Create, edit and review original scientific SVG elements for SVG Case and svguest. Choose a scientific view and Basic or Detailed drawing, preserve editable groups and parts, and prepare compatible Mono and Color artwork.
---

# SVG Case

Use [PROMPT.md](PROMPT.md) to plan an original drawing. Read [DESIGN.md](DESIGN.md) for the normative specification and [REVIEW.md](REVIEW.md) when comparing alternatives or planning a library migration. In the repository also follow the root AGENTS.md.

1. Establish what the user needs to recognize, which state is supported by evidence, the final size and the parts they will change. Preserve a record of the scientific basis in the review. Separate factual evidence from permission to reuse artwork.
2. Search for the object and its related views. For a revision, check the replacement procedure in [REVIEW.md](REVIEW.md#replacing-an-entry). Inspect the actual render and parts before reuse. Use Basic for a small repeated subject or Detailed for an editable focal subject. A component, complete object and contextual interaction have different uses. The catalog field `kind` describes structure.
3. Sketch the silhouette, joints and occlusions. Inspect the unlabelled outline at the intended size. Resolve the distinguishing structure first. Apply the palette after geometry works. Use §11 for subject-specific tests.
4. Keep the drawing editable at two levels. A group owns the elements that move or disappear together. Its children own separately colored surfaces and real linear features. In paired drawings preserve shared edit IDs. In an existing asset preserve all public IDs and check its related views and ports.
5. Render at 256 and 64 px and at the intended placement size. Actually exercise the edits. Compare with the closest alternative and check the exposed surfaces. Follow the checklist in §13.

For a revision, separate the reader's comments about recognition, shape, color, detail and comfort. Check which version appeared on each side for that subject and which sizes were viewed. Preserve each useful quality while redrawing the weak parts. For a physical object, prefer convincing posture and construction, softly related surface colors and selective internal detail. For a diagram, let the topology or data lead. Keep personal review records outside the catalog.

## Variation across a series

Record a shared `series.id` and a `stage` or `form` for comparable subjects. Use a separate `illustration.family` for each Basic and Detailed pair. Keep stable edit IDs for homologous parts. At the same detail level, verify a stage change in the catalog and check the aspect ratio after hiding the root or shoot. Use `fit: "bbox"` to export a compact standalone drawing. Retain canvas coordinates for aligned tracks.

## Repository delivery

Author `icons/{id}.svg` in canonical Mono and `meta/{id}.json` in English. Derive the palette from the role and material tables. Populate the optional `illustration` record for reviewed pairs. Run `python scripts/sync_repo.py --sync`, then `python scripts/sync_repo.py` and `node --test mcp/test/*.test.mjs`. Inspect isolated image previews. Never edit the generated editions or indexes by hand.

For each member of a pair, use the same `family`, `role` and `view`. List the other ID in `relations.matchedViews`. Each target must exist in both the SVG and `description.parts` for this member. Empty edit lists are valid. For example, the Basic rice metadata includes this record.

```json
{
  "illustration": {
    "family": "rice-plant",
    "detail": "basic",
    "role": "object",
    "view": "side-profile",
    "hide": ["panicle-left", "panicle-right", "roots"],
    "recolor": ["leaf-front-blade", "leaf-upright-blade", "center-tiller-stalk"]
  }
}
```

Use `basic` or `detailed` for detail, and `object`, `component` or `context` for role. Supported views are `side-profile`, `oblique`, `three-quarter`, `top-down`, `cross-section` and `longitudinal-section`. Leave unsupported legacy views untagged. An editable figure template belongs in `mcp/examples/`.

## Existing artwork and provenance

For `faithful-restoration`, retain the permitted source geometry, structure, shading sequence and palette under the structural rules in AGENTS.md. Keep all attribution. A new interpretation needs an independent drawing and its own ID. Never use a commercial icon library as source geometry. For an external reference follow the provenance requirements in AGENTS.md.
