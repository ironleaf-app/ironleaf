# Build a dashboard

Open **Dashboards → Build a dashboard**. Search for projects, budgets, enabled packs, files, folders or tags. Tick sources and move the most important one to the top. The composition preview shows the actual cards and connections before you save.

- **Briefing** gives the first source more room. Use it for a project review supported by a budget and meeting notes.
- **Comparison** places sources in parallel columns on the canvas. Two projects each have their own status, next actions, and dates and risks.
- **Sequence** connects sources in the order you choose. Use it to walk from evidence to a project and then to its follow-up.

A project expands into three panels that read its current source. A note shows its sections and unfinished tasks. A budget shows spending against its limit. A pack can read a summary on demand and open its local action forms. Switches and access settings still apply.

**Open canvas** switches from reading to arranging the same saved board. Move a card, add a connection or add a dashboard source from the canvas background menu. **View dashboard** returns to reading. The index focuses a card and connection links take you to their destination. Existing canvases also have a reading view. Choose **Save a dashboard copy** to keep the current arrangement in your dashboard library.

From a pack header, project menu or a file or folder menu, start a dashboard with that source already selected. Saved dashboards live under `Dashboards/` as JSON Canvas files.

## Working with an assistant

Ask “Build a comparison dashboard for the two projects” or “Add the Money pack to my planning canvas.” With write access, the assistant can call `dashboard_create` or `dashboard_add_sources` and then inspect the result with `canvas_get`. The side chat and local MCP use the same operations. `ironleaf_guide` searches the current feature directory. The tool list on the connection determines which operations are available.

Suppliers shows the quote comparison, including recorded terms and lead times. Accepting a quote updates its source record. Weekly compares a selected week with the preceding calendar week. Publications uses the same edition production board in the dashboard and the edition studio. Its stage, owner and deadline are saved on the edition note.
