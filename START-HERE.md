# CNA: Sandfront

Open [Sandfront-3D.html](Sandfront-3D.html) in a browser after cloning. Choose **Combined operations** and **Auto-deploy & play**. The [standalone atlas](Sandfront-Atlas.html) works offline too.

- [3D map, unit supplies, Air and Navy](theatre3d/README.md) covers controls, example positions, tests and the 3D build.
- [Base game](README.md) and [build notes](BUILD.md) describe the simulation, local server, web client, pinned upstream Rust engine and included patches.
- [Model play](AGENT_PLAY.md) covers the existing terminal and browser interfaces. The fifth [print](Sandfront-Print/05-CNA-Sandfront-Command.jpg) depicts a proposed MCP server and agent workflow.
- [Coverage review](audit/README.md) documents tested interactions and outstanding differences.
- [Print studio](Sandfront-Print/studio) contains the rendering scripts. The [five postcard JPEGs](Sandfront-Print) are ready for printing.

The 3D packaging script checks the original Sandfront.zip and its contents against the working tree. Keep this input intact. Build changed distributions in a separate checkout to preserve the original release.
