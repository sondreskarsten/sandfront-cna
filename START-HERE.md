# CNA: Sandfront

## [Play Sandfront in your browser](https://sondreskarsten.github.io/sandfront-cna/)

Click the link above and wait for the title screen. To follow the illustrated opening, replace the random **Seed** with **7**. Otherwise, keep the default settings.

Click **Play vs computer** to lead the Axis in **Graziani’s Offensive**. Both armies deploy automatically.

Already playing? Click **Continue campaign** if it appears.

See the [illustrated guide](README.md) for first orders and the [save instructions](README.md#save-and-resume) to move a campaign between the web and offline versions.

<details>
<summary><strong>Play offline with Chrome on Windows</strong></summary>

1. Click [the Sandfront-3D.html file page](https://github.com/sondreskarsten/sandfront-cna/blob/main/Sandfront-3D.html).
2. In the upper right of the file page, click the down arrow labelled **Download raw file**.
3. When the download finishes, hold **Ctrl** and press **J** to open Chrome’s downloads.
4. Click **Sandfront-3D.html** to open the game. Keep this one file to play offline.

</details>

## More about Sandfront

- The [standalone atlas](Sandfront-Atlas.html) works offline.

- [3D map, unit supplies, Air and Navy](theatre3d/README.md) covers controls, example positions, tests and the 3D build.
- [Base game](README.md) and [build notes](BUILD.md) describe the simulation, local server, web client, integrated Rust workspace and original patches.
- [Model play](AGENT_PLAY.md) covers the existing terminal and browser interfaces. The fifth [print](Sandfront-Print/05-CNA-Sandfront-Command.jpg) depicts a proposed MCP server and agent workflow.
- [Coverage review](audit/README.md) documents tested interactions and outstanding differences.
- [Print studio](Sandfront-Print/studio) contains the rendering scripts. The [five postcard JPEGs](Sandfront-Print) are ready for printing.

[Rust integration](RUST-INTEGRATION.md) documents the campaign clock, order history and remaining JavaScript modules. The root `Sandfront.zip` is a historical v1 replay reference.
