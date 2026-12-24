# Air and naval review • 24 December 2026

The three reviewers accepted the third integrated render set on build 5481936. The original campaign, order engine and map data remain unchanged.

| Reviewer | First render | Second render | Final result |
| --- | --- | --- | --- |
| Air | Idle and assigned aircraft were hard to distinguish. A support icon covered a wing. | Outlined and solid planes, blue streamers and unobstructed aircraft passed. The counter panel still read “Nothing here” at an air base. | [A7 after combat](service-air.png) shows the counter list is empty. [A7 assigned](service-assigned-inspect.png) shows a flight commitment independently of readiness. |
| Navy | A ship centred on its coastal hex appeared on land. Small screens obscured the hull. | Ships moved onto water and phone layouts exposed the model. Alexandria’s label crossed the turrets. | [Alexandria](service-fleet-phone.png) clears the hull. [At sea](service-sea.png) the dotted line links the model to its actual hex. |
| Models and layout | The aircraft signal touched the tail. The phone dock hid units. | Lower signals and expanded views passed. Short screens still had offset captions. | [Landscape](service-cargo-short.png) aligns the four readings. The mooring line can be subtle against buildings at phone scale. |

## Checks

- All nine air openings, a 31-order flight sequence, all 19 Commonwealth warships and a station order. The coastal tests include four cargo types, a voyage, unloading and the port limit.
- Seven live positions rendered offline with 29 captures. Pin selection, keyboard navigation, reopening the inspector, changing command and returning from Panorama were exercised in a browser. The cargo unload produced an identical save to the same command in the engine.
- The original game and both 3D camera views agreed on 19 Combined and six Land orders. The offline map check, loopback server, ground roster and WebGL fallback checks passed.

See [Air and naval resources](README.md#air-and-naval-resources) for the visual key and playable positions. The models illustrate the reported status. An unknown count stays unknown. Off-map locations have roster entries and inspectors without invented map coordinates.
