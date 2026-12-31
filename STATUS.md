# SVG Case release status

**v2.0.0 · 2026-12-31** · [Next steps](PLAN.md) · [Migration from v1.9.4](#migration-from-v194)

The library contains **1,109 entries** in nine categories. Each entry includes a Mono SVG, a generated Color SVG and a metadata record. Compared with v1.9.4, 369 IDs were added, 20 were retired and 143 retained IDs received revised source drawings. All 740 retained entries keep their previous SVG part IDs.

## Drawing progress

| Area | Work completed | Review still open |
|---|---|---|
| Plants and crops | 409 entries across 35 developmental series and standalone views. The series contain 177 Basic/Detailed pairs. Stage changes preserve the chosen detail level. | Check how the new junctions read in a figure at print size. |
| Plant anatomy | Of the 71 drawings queued at `b0a5c58`, four reference sections and 65 further entries were redrawn. Two licensed restorations retain the original geometry and credits. | Use the four reference sections to compare the clarity of tissue boundaries in the other 65. |
| Grafting | Refined the shoot, leaf nodes, graft union and root collar. The [figure template](mcp/examples/plant-anatomy.svg) combines a whole plant, a union and a sieve element with a companion cell. | Test the same figure with the wrap hidden and a tissue recolored. |
| Catalog and MCP | Added detail, stage and form selection, fitted exports, editable part suggestions and Chinese plant searches. The Edge server loads artwork in compressed blocks. | Check saved figure edits against the replacement IDs below. |

The latest [junction pass](https://github.com/JieqiangHe/svgcase/compare/c28ae27...d4b9c23) covered 434 candidates, including the 409 crop entries. It revised 246 drawings across 130 subjects (116 pairs and 14 single views). This count overlaps the categories above. Use `c28ae27` as the before revision and `d4b9c23` as the after revision. The first comparison is `apple-seedling-detailed`.

The [primary root](meta/root-cross-section-dicot.json), [leaf](meta/leaf-cross-section.json), [anther](meta/anther-cross-section.json) and [heart-stage embryo](meta/embryo-heart-stage.json) are the reviewed visual references. The latest comparison set remains open for feedback. Automated checks cover structure and behavior. Scientific interpretation and visual acceptance require separate review.

## Migration from v1.9.4

The following old IDs resolve through the catalog and MCP. Direct paths under `icons/`, `icons-color/` and `meta/` now use the current IDs. Before replaying a saved figure, use `get_icon_details` to check the stage, part names and available edits. For example, `rice-plant` now resolves to the detailed grain-filling view. Its panicle groups can be edited individually.

| Retired ID | Current ID |
|---|---|
| `rice-plant` | `rice-plant-detailed` |
| `wheat-plant` | `wheat-fruiting-detailed` |
| `maize-plant` | `maize-flowering-detailed` |
| `sorghum-panicle-plant` | `sorghum-fruiting-detailed` |
| `setaria-viridis-plant` | `setaria-fruiting-detailed` |
| `arabidopsis-bolting` | `arabidopsis-fruiting-detailed` |
| `nicotiana-benthamiana` | `nicotiana-flowering-detailed` |
| `rapeseed-plant` | `rapeseed-flowering-detailed` |
| `tomato-plant` | `tomato-fruiting-detailed` |
| `soybean-plant` | `soybean-fruiting-detailed` |
| `cotton-plant-bolling` | `cotton-fruiting-detailed` |
| `medicago-truncatula-plant` | `medicago-fruiting-detailed` |
| `populus-tree-sapling` | `populus-vegetative-detailed` |
| `marchantia-thallus-gemma` | `marchantia-gemma-cups-detailed` |
| `prc1-disc` | `complex-symbol` with the PRC1 preset |
| `prc2-disc` | `complex-symbol` with the PRC2 preset |

Four retired entries have no automatic replacement. They are `aphid-phloem-stylet`, `caterpillar-leaf-herbivory`, `whitefly-leaf-vector` and `physcomitrium-gametophyte`. Use the [v1.9.4 archive](https://github.com/JieqiangHe/svgcase/releases/tag/v1.9.4) to reproduce figures that need the original artwork.
