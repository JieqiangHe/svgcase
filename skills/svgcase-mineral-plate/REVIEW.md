# Reviewing svgcase for research figures

## What should survive reduction?

A reviewer should be able to identify a subject, distinguish its state from a plausible alternative and make the edit needed for a figure. At final size, the figure's primary evidence should receive attention before supporting equipment or decorative surface detail. Check these goals separately from personal preference.

The [Nature research figure guide](https://research-figure-guide.nature.com/figures/preparing-figures-our-specifications/) discusses accessible colors, editing and the removal of distracting graphics. The [Cell Press graphical abstract examples](https://crosstalk.cell.com/hubfs/Files/GA_guide.pdf#page=2) demonstrate simplifying a particular message, including changing the reading order and emphasis. [Science's revised manuscript guide](https://spj.science.org/content/page/instructions-preparing-revised-manuscript) discusses the size of lettering after reduction. Each has its own scope. A graphical abstract and a research data panel serve different purposes. The proposals below are svgcase design choices. No reader preference or publisher endorsement is assumed.

## Draw to the question

| Family | Evidence and structure to preserve | Remove or correct first |
|---|---|---|
| Plants and crops | Habit at one stage, nodes, leaf insertion, load on an inflorescence | Mirrored rows of leaves, a generic clump of roots, unverified cultivar markings |
| Plant anatomy and associated insects | Tissue boundaries and orientation, or diagnostic appendages and their origins | Repeated cell stamps, a host or mode of feeding implied by a standalone animal |
| Cells and membranes | Compartment continuity, sidedness and contact with the adjacent panel | Doubled seams and gratuitous internal texture |
| Nucleic acids | Strand continuity, polarity and base pairing | Decorative twists or dense labels obscuring the path |
| Proteins | Supported topology, interfaces and relevant subunit counts | Invented binding sites and molecular surfaces beyond the evidence |
| Molecules and marks | Chemical identity or explicit schematic meaning, attachment and valence | Unexplained badges and decorative geometry mistaken for bonds |
| Labware | A mechanism, the plane of the work surface, empty and occupied states | Ornamental panels, invented readings and conflicting viewpoints |
| Omics charts | The intended comparison, legible axes and documented data | Placeholder values presented as measurements |
| AI and ML | Inputs, transforms, outputs and direction of information | A generic motif that obscures how the model is used |

### Two briefs

- **Small subject.** Show an isolated wingless aphid in side view in a 12 mm overview. Preserve thoracic attachments, paired cornicles and the cauda. The user will change the abdominal color. Leave the host and transmission claim out. A reader should distinguish the insect from a feeding interaction and should not infer a species from the selected colors.
- **Focal subject.** Show rice morphology at grain filling with one inset for the panicle. Keep branching visible when it is separated from the plant. Draw representative spikelets without implying a yield measurement. In the [editable example](../../mcp/examples/rice-views.svg), the two grain views represent anatomy at a second magnification. The enlarged views are schematic. Do not add a scale bar.

## Turn comparisons into revisions

Resolve left and right against the version IDs for **each subject**. Count a size comparison only if the reader viewed that size. Preserve a tie, a rejection of both versions and an unanswered question as separate outcomes. A forced preference can coexist with a serious objection. Check free text in every field. Record recognition only if a subject or state was actually named.

Separate the response into shape, color, prominence and intended use. If the reader likes the color of one instrument and the depth of the other, retain the first housing palette and reconstruct the second recess in the correct projection. If both insect drawings feel uncomfortable, try a settled posture at figure scale while keeping diagnostic anatomy. Review the resulting drawing against both inputs, including the unaltered parts. Treat these choices as design hypotheses until checked. Keep raw answers and private reference material outside the distributed library.

## Review in batches

1. Run `node scripts/review_queue.mjs > review-queue.csv` in the checkout to start a new review. Keep completed notes separately. Each row links the two SVG editions, metadata, sibling and source policy. A missing provenance record establishes no rights on its own. Preserve faithful restorations and their attribution. Review any other source records before changing artwork.
2. Start with mixed selections. For rice water stress compare a whole plant, a stoma and a membrane component. Check that changes of scale are clear. For apple and aphid compare the standalone animal and a feeding interaction. The winged and wingless morphs cannot represent the same individual in a close-up. For an RNA overview compare labware, a strand and a matrix. Separate observations from model output. These are sets for review, not assertions of a mechanism.
3. Inspect a silhouette, the two 64 px thumbnails and both 256 px drawings. Place the proposed drawing next to ordinary figure lettering and a data panel. Check line weight, spacing, legibility after reduction and whether another mark competes with the result. Render an actual hide and recolor edit. Record the evidence, issue and proposed decision. Choose keep, correct, redraw as a sibling or preserve with attribution.
4. For a preference test, use the **same** subject, stage, view, size, surrounding panel and edit task in both versions. Randomize left and right. Conceal the artist, journal and version. Ask readers to name the subject and state before asking which they prefer. Record misidentifications, failed edits, preferences including ties, and the reasons separately. Include both subject specialists and readers from other disciplines. Report the sample and counts. A more attractive drawing that changes the scientific interpretation needs correction before comparison.
5. Migrate a family after the shared edit IDs, geometry, source obligations, in-context comparison and representative client searches have been checked. Prefer a new sibling where meaning or IDs would change. Preserve published compositions. Recheck both source and generated assets. Keep unresolved decisions visible in the queue.
