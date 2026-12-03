# Build a dashboard

Open **Dashboards → Build a dashboard**. Search for projects, budgets, enabled packs, files, folders or tags. Tick sources and move the most important one to the top. Switch between the dashboard outline and the canvas preview to inspect both layouts before you save. The Dashboards library previews your most recently updated board and lists its live sources.

- **Briefing** gives the first source more room. Use it for a project review supported by a budget and meeting notes.
- **Comparison** places sources in parallel columns on the canvas. Two projects each have their own status, next actions, and dates and risks.
- **Sequence** connects sources in the order you choose. Use it to walk from evidence to a project and then to its follow-up.

A project expands into three panels that read its current source. The briefing brings overdue actions, open risks, monthly spending and budget exceptions up front when their sources are present. Follow an overdue action to its exact spot in the project or a budget exception to its payments for this month. Use Back from the payments to return to the dashboard. A note shows its sections and unfinished tasks. A pack can read a summary on demand and open its local action forms. Switches and access settings still apply.

**Open canvas** switches from reading to arranging the same saved board. **Show on canvas** selects and centres a specific panel's card. Move a card, add a connection or add a dashboard source from the canvas background menu. **View dashboard** returns to the corresponding panel when one card is selected. The source index filters the briefing and panels, and connection links take you to the linked panel. Existing canvases also have a reading view. Choose **Save a dashboard copy** to keep the current arrangement in your dashboard library.

From a pack header, project menu or a file or folder menu, start a dashboard with that source already selected. Saved dashboards live under `Dashboards/` as JSON Canvas files.

## Working with an assistant

Ask “Build a comparison dashboard for the two projects” or “Add the Money pack to my planning canvas.” With write access, the assistant can call `dashboard_create` or `dashboard_add_sources` and then inspect the result with `canvas_get`. It sees the source sections in dashboard order and the corresponding card IDs and links. The side chat and local MCP use the same operations. `ironleaf_guide` searches the current feature directory. The tool list on the connection determines which operations are available.

Suppliers shows the quote comparison, including recorded terms and lead times. Accepting a quote updates its source record. Weekly compares a selected week with the preceding calendar week. Publications uses the same edition production board in the dashboard and the edition studio. Its stage, owner and deadline are saved on the edition note.
