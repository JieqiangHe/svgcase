# Mineral Plate drawing prompt

Use this brief for **one original scientific element**. For an existing drawing, keep its IDs, meaning and editing behavior. Licensed faithful restorations follow the separate preservation rules in DESIGN.md. For a multi-object figure use the composition prompt.

Design for a research figure at its final size. A reader should be able to point to the structure that matters and explain the intended relationship. Use an observed form for a physical subject and an explicit schematic for an abstract relationship. Give supporting objects less contrast than the finding. Keep the figure intelligible in grayscale. A journal or a commercial library name alone gives no scientific or visual specification.

## Decide what the drawing must communicate

1. Establish the subject, state or stage, view, intended display size and intended edits. Decide whether the user needs a part, a whole object or an interaction. Keep a reusable object free of incidental hosts, samples and annotations. Put combinations in a separate editable figure.
2. Check the identifying structures against appropriate evidence. Use a flora or specimen for plant habit, a morphological key for an insect, an instrument diagram for mechanical relationships or a primary structural reference for molecular topology. Verify counts, attachment sites, polarity and sidedness where relevant. Preserve uncertainty. Use a generic description when species or model cannot be supported. Never invent measurements, sources, assay results or a mechanism.
3. Start on a blank canvas. Extract facts from references. Choose the pose, framing, contours, colors and overlaps yourself. Never trace or extract commercial artwork. Use an existing library neighbor to check scale and compatibility only. Give scientific sources and material assumptions outside the SVG when the response format permits.
4. Separate stable features from individual variation. When a broad identity is requested, compare independent examples and retain the features they share. Omit incidental damage, clone-specific pigmentation, an unusual pose and model-specific controls. Keep the relevant identifying differences when the requested comparison depends on them. For a named species, verify the diagnostic characters or reduce the specificity of the claim.

## Draw the silhouette first

Pick the few landmarks that distinguish the subject from its closest look-alike. Block the mass, axes, attachment points and the open spaces between them. Check the outline with color and labels removed. If identity depends on a caption, a display graphic or a texture, reconsider the view before adding detail.

- Plants grow from nodes. Follow a stem through each insertion. Vary blade length, bend, foreshortening and overlap with age and position. A loaded panicle hangs from branching axes. Keep open space between clusters. Draw the petiole, blade and veins as one selectable leaf.
- For an insect, select the life stage and morph. On an adult, place three leg pairs on the thorax, construct the joints, then let the body occlude the far side. Show diagnostic appendages in the right place. A wingless aphid has a pear-shaped abdomen with paired cornicles, distinct from its walking legs.
- For equipment, choose the face that exposes the mechanism. Establish one viewpoint for the housing, recesses and hinge. Rotate the lid about that hinge. Draw the complete empty seat before placing any removable sample. Mask the controls and check the instrument is still identifiable.
- For a molecule, membrane or section, place the functional interface first. Keep subunits countable where the count is meaningful. Show the actual path of a strand, channel or fold. Use the relevant fixed ports in DESIGN.md. For charts and computational diagrams preserve the operation and data relationships. Omit invented data.

## Set emphasis at the actual size

- **Basic** is for repeated symbols and small placements. Redraw small contours, widen useful gaps and suppress secondary texture. Retain the distinguishing anatomy and state. Check at 64 px and the requested placement size.
- **Detailed** is for a focal subject or a part the user will edit. Resolve the relevant anatomy, material boundaries and occlusions at 256 px or the requested size. At 64 px the object should still read as a whole. Fine detail may merge quietly.
- Keep paired drawings consistent in subject, stage, orientation, attachment points and common edit IDs. A change of state needs its own description. Choose Basic for small context and Detailed for a focal edit when the user leaves the choice open. Detail and structural kind are independent.

Use a quiet outer contour and lighter internal edges. Separate adjacent planes with value before adding lines. Use flat local color, pigment and overlap to describe volume. Reserve the strongest contrast for the distinguishing feature. Leave uninterrupted surfaces. Avoid generic shine, gradients, shadows, ornamental marks and repeated outlines at every seam.

Challenge each mark. A second boundary between two related shapes can falsely imply another layer. A symmetric spray of leaves, evenly spaced marks on a soft body or an oversized control panel can overwhelm the scientific cues. Correct the growth pattern, surface or proportions before trying another palette. Keep a detail only when it helps identification, comparison or an intended edit.

## Build and verify the deliverable

Group by edit. Keep a whole panicle, tube pair or leaf removable together with its attached details. Give each paintable surface its own stable kebab-case ID. Keep underlying geometry complete. Name the exact recolorable leaves separately from groups used for hiding or moving. Try both a requested color change and a removal when meaningful. Inspect the rendered difference, neighboring parts and newly exposed surfaces. A matched ID alone proves only existence.

Use one standalone 256 × 256 SVG with viewBox="0 0 256 256" and one root group named for the object. Keep geometry within [18, 238]. Use native paths and primitives, no bitmap, scale transform, filter or clipping trick. Use closed filled shapes and reserve open strokes for real linear features. For any essential text use editable bold Liberation Sans, Arial, sans-serif and sizes 24, 14 or 12. Omit captions.

For repository work follow AGENTS.md and DESIGN.md §§3–10. Author Mono and English metadata only. Preserve the exact source style block and place id immediately before class. Select role or material tokens by tone. Generate Color and indexes with sync_repo.py. For a standalone color request use the token table from the design guide or list_catalog_overview with section mineral_tokens, with darker tonal outlines. Respect the requested edition and output format.

Use this style block in Mono. Use the fill classes for surfaces and combine with `ink` for contours. Add `detail` to a fine stroke. An open line takes `fill="none"`. Use integer coordinates, with up to two decimals for plants, plant anatomy and labware.

```svg
  <style>
    .ink { stroke:#1a1a1a; stroke-width:2;
           stroke-linecap:round; stroke-linejoin:round }
    .solid { fill:#1a1a1a }
    .fill { fill:#ffffff }
    .fill-accent { fill:#d8d8d8 }
    .fill-deep { fill:#8f8f8f }
    .detail { stroke-width:1 }
  </style>
```

Check both editions when available. Inspect silhouette, visible attachment, projection, spacing, actual edits and scientific claims. Place the element next to a real panel, its smallest label and one neighboring element at final size. Verify the reader can tell object identity, experimental state and observed results apart. Where validation or rendering tools are unavailable, report that limit separately when allowed. Deliver the requested artwork without embedding notes or review text in the vector.
