# Full theatre visual review

The independent Agentic Council visual audit rated the [original Fit view](before-fit.png) 4/10 and the [first atlas comparison](compare.png) design 8/10 before the final marker fixes. These are subjective review scores. The linked comparison shows the revised design.

## Findings and changes

1. **Hierarchy.** At 1920 × 1080 the map filled only 450 of 1,006 available vertical pixels. The order button and crowded unit stacks drew attention before the geography. The new [Atlas](../Sandfront-Atlas.html) gives the map the full window. Compare shows the wider region, while the Campaign and Geography tabs use the whole available width independently. Fit retains the original proportions for precise picking.
2. **Type and contrast.** The original sea title was about four pixels tall. Town labels now use upright Plex with a dark halo. Italic region names and the sea title have distinct sizes. The full campaign export places the location markers on their exact cell centers. Leader lines carry names away from crowded markers.
3. **Color and shape.** The first strategic render exposed the shadow rectangle from each unit counter. Those beige markers concealed the front. The revised [Fit view](fit.png) draws a rust square for Axis and a blue circle for Commonwealth. The original detailed counters return on hover or at tactical zoom in counter mode.
4. **Geography.** The game view preserves the Malta inset. The reference view shows its physical separation from Libya. Elevation shading now distinguishes the coastal uplands from the depressed basin inland. The green Nile valley widens into the Delta. The frame of the game picture includes decorative margin scenery, so only the game can determine whether a destination is playable.
5. **Small screens.** Each map can be scrolled horizontally. Choosing a location recenters both maps around that place. The footer remains available on a [phone](phone-atlas.png). The full-resolution [map pair](comparison-print.png) can be exported from the standalone viewer.

## Contrast checks

Ratios use relative luminance of the specified solid colors. Map texture, antialiasing and transparency can vary the final pixels. This is a visual review of the atlas, not a whole-game accessibility certification.

| Pair | Colors | Ratio |
|---|---|---|
| Town label and halo | #FFFBE8 / #312112 | 14.90 |
| Header type and background | #F9EED3 / #1C302B | 12.08 |
| Active tab and text | #F4C267 / #152824 | 9.38 |
| Axis marker rim and fill | #FFF8D6 / #982E0E | 7.19 |
| Commonwealth marker rim and fill | #FFF8D6 / #154377 | 9.35 |
