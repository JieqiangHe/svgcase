# SVG Case review plan

Resume from the [v2.0.0 checkpoint](STATUS.md). The first task is to finish visual review of the current plant drawings. Keep the current artwork when the scientific identity, connections and editing behavior are clear.

## Next review

1. Start with `apple-seedling-detailed`. Compare the leaf node, root collar and lateral roots against `c28ae27` at matching scale. Repeat in Basic. Sample a woody stem in grapevine and brace roots in sorghum. Inspect the whole plant before deciding whether a local change helps.
2. Check the remaining anatomy feedback against the four [reference sections](skills/svgcase-mineral-plate/REVIEW.md#plant-anatomy-review-plan). Prioritize the sieve element and companion cell, sieve plate, wall and membrane, ovules and graft interfaces. Check soil tiles and stress symbols in context. Record any unsupported marks or unclear contacts by part ID.
3. Render the [graft model](mcp/examples/plant-anatomy.svg) with `hydrate_figure_svg`. Compare the wrapped and exposed plant, recolor a conducting tissue and inspect the result at the intended figure width. Verify that removing a part leaves its neighbors intact.

## Subsequent collections

| Order | Focus | First decision |
|---|---|---|
| 1 | Cells and membranes | Compare `plant-cell-overview`, `root-hair-cell`, `plasmodesma` and `chloroplast`. Follow each wall and membrane across magnifications. |
| 2 | Labware and assays | Compare lid, well and housing perspective across the cycler, qPCR instrument, growth chamber and sequencer. |
| 3 | Proteins and nucleic acids | Check strand direction, label placement and reusable complex components in an RNA figure. |
| 4 | Omics and machine learning | Keep measured data, model inputs and predictions distinguishable in a plant multi-omics figure. |
| 5 | Molecules and marks | Check attachment points and chemical labels on a carrier before merging similar entries. |

Use the [review procedure](skills/svgcase-mineral-plate/REVIEW.md#review-in-batches) for each batch. Keep completed notes separate from a freshly generated worksheet. Record the reference, scientific limit, affected ID, decision and edit outcome. Preserve licensed restorations and their credits. Replace superseded drawings under their current IDs whenever the biological meaning is unchanged.
